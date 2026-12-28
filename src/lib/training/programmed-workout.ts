import {
  and,
  asc,
  count,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  notInArray,
} from "drizzle-orm";
import { db } from "../db";
import { rowToWorkout } from "../db/mappers";
import {
  assignedWorkouts,
  classSessions,
  gymClasses,
  gymEquipment,
  gyms,
  memberships,
  programmedWorkouts,
  reservations,
  workoutResults,
  workouts,
} from "../db/schema";
import { MembershipRole } from "../domain/models/gym";
import { Equipment } from "../domain/models/equipment";
import type { ProgramOptions } from "../domain/programming";
import {
  findRecoveringMuscles,
  findStationWarnings,
  programWorkout,
  recoveringMusclesLoadedBy,
} from "../domain/programming";
import type { StationWarning } from "../domain/programming";
import type { Muscle } from "../domain/models/body";
import { getMovement } from "../domain/movements/library";
import { MAX_SEGMENTS, type Workout } from "../domain/models/workout";
import { changeProgrammedWorkoutFormat } from "../domain/programming/manual-workout";
import { newId } from "../ids";
import { programmedWorkoutSchema } from "../validation";
import { materialiseAssignedWorkout } from "./assigned-workout";

export interface ProgrammedWorkoutWriteResult {
  programmedWorkoutIds: string[];
  recoveringMuscles: Muscle[];
  warningMuscles: Muscle[];
  stationWarnings: SessionStationWarning[];
}

export interface SessionStationWarning extends StationWarning {
  classSessionId: string;
}

export function toProgrammedSourceWorkout(source: Workout): Workout {
  const withFormatDefaults = {
    ...changeProgrammedWorkoutFormat(source, source.format),
    ...source,
  };
  return {
    ...withFormatDefaults,
    movements: source.movements.map((prescription) => {
      if (prescription.load === undefined) return prescription;
      const movement = getMovement(prescription.movementId);
      if (!movement || movement.loadType !== "weighted") return prescription;
      if (!prescription.rxLoad) {
        throw new Error(`Source Workout lacks a female Rx load for ${movement.name}`);
      }
      const { load, ...withoutLoad } = prescription;
      return withoutLoad;
    }),
  };
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type TargetSession = {
  id: string;
  localDate: string;
  startsAt: Date;
};

function sortedMuscles(muscles: ReadonlySet<Muscle>): Muscle[] {
  return [...muscles].sort((left, right) => left.localeCompare(right));
}

type FloorRow = {
  equipment: string;
  stationCount: number | null;
};

async function findSessionStationWarningsInTransaction(
  tx: Transaction,
  sessions: readonly TargetSession[],
  workout: Workout,
  floorRows: readonly FloorRow[],
): Promise<SessionStationWarning[]> {
  const stationCounts = Object.fromEntries(
    floorRows
      .filter(({ stationCount }) => stationCount !== null)
      .map(({ equipment, stationCount }) => [equipment, stationCount!]),
  ) as Partial<Record<Equipment, number>>;
  const headcountRows = await tx
    .select({
      classSessionId: reservations.classSessionId,
      value: count(),
    })
    .from(reservations)
    .where(
      inArray(
        reservations.classSessionId,
        sessions.map(({ id }) => id),
      ),
    )
    .groupBy(reservations.classSessionId);
  const headcounts = new Map(
    headcountRows.map(({ classSessionId, value }) => [classSessionId, value]),
  );

  return sessions.flatMap((session) =>
    findStationWarnings(
      workout,
      stationCounts,
      headcounts.get(session.id) ?? 0,
    ).map((warning) => ({ ...warning, classSessionId: session.id })),
  );
}

export async function lockProgrammingGymInTransaction(
  tx: Transaction,
  gymId: string,
  athleteId: string,
  notFoundMessage: string,
): Promise<number> {
  const [gym] = await tx
    .select({ recoveryWindowHours: gyms.recoveryWindowHours })
    .from(gyms)
    .where(eq(gyms.id, gymId))
    .limit(1)
    .for("update", { of: gyms });
  if (!gym) throw new Error(notFoundMessage);
  const [membership] = await tx
    .select({ role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.gymId, gymId),
        eq(memberships.athleteId, athleteId),
      ),
    )
    .limit(1)
    .for("key share");
  if (
    membership?.role !== MembershipRole.Owner &&
    membership?.role !== MembershipRole.Coach
  ) {
    throw new Error(notFoundMessage);
  }
  return gym.recoveryWindowHours;
}

async function lockTargetSessionsInTransaction(
  tx: Transaction,
  gymId: string,
  target: { localDate: string } | { classSessionId: string },
  notFoundMessage: string,
): Promise<TargetSession[]> {
  const sessions = await tx
    .select({
      id: classSessions.id,
      localDate: classSessions.localDate,
      startsAt: classSessions.startsAt,
    })
    .from(classSessions)
    .innerJoin(gymClasses, eq(gymClasses.id, classSessions.classId))
    .where(
      and(
        eq(gymClasses.gymId, gymId),
        "localDate" in target
          ? eq(classSessions.localDate, target.localDate)
          : eq(classSessions.id, target.classSessionId),
        isNull(classSessions.cancelledAt),
      ),
    )
    .for("update", { of: classSessions });
  if (sessions.length === 0) throw new Error(notFoundMessage);
  return sessions;
}

async function deriveRecoveryMusclesInTransaction(
  tx: Transaction,
  gymId: string,
  targetSessions: readonly TargetSession[],
  windowHours: number,
): Promise<Set<Muscle>> {
  if (windowHours === 0) return new Set();
  const earliestHistory = new Date(
    Math.min(...targetSessions.map(({ startsAt }) => startsAt.getTime())) -
      windowHours * 60 * 60 * 1_000,
  );
  const latestTarget = new Date(
    Math.max(...targetSessions.map(({ startsAt }) => startsAt.getTime())),
  );
  const history = await tx
    .select({
      gymId: gymClasses.gymId,
      startsAt: classSessions.startsAt,
      workout: programmedWorkouts.workout,
    })
    .from(programmedWorkouts)
    .innerJoin(
      classSessions,
      eq(classSessions.id, programmedWorkouts.classSessionId),
    )
    .innerJoin(gymClasses, eq(gymClasses.id, classSessions.classId))
    .where(
      and(
        eq(gymClasses.gymId, gymId),
        gt(classSessions.startsAt, earliestHistory),
        lt(classSessions.startsAt, latestTarget),
        isNull(classSessions.cancelledAt),
        notInArray(
          classSessions.id,
          targetSessions.map(({ id }) => id),
        ),
      ),
    );

  const recovering = new Set<Muscle>();
  for (const session of targetSessions) {
    for (const muscle of findRecoveringMuscles(
      history,
      gymId,
      session.startsAt,
      windowHours,
    )) {
      recovering.add(muscle);
    }
  }
  return recovering;
}

export function parseProgrammedWorkout(raw: unknown): Workout {
  const parsed = programmedWorkoutSchema.parse(raw);
  for (const prescription of parsed.movements) {
    if (prescription.load !== undefined) {
      throw new Error("Programmed loads must use an Rx Pair");
    }
    const movement = getMovement(prescription.movementId);
    if (!movement) throw new Error(`Unknown Movement: ${prescription.movementId}`);
    if (movement.loadType === "weighted" && !prescription.rxLoad) {
      throw new Error("Weighted Movements require an Rx Pair");
    }
    if (movement.loadType !== "weighted" && prescription.rxLoad) {
      throw new Error("Rx Pairs apply only to weighted Movements");
    }
  }
  return parsed as Workout;
}

async function assertSourceWorkoutExists(
  tx: Transaction,
  gymId: string,
  sourceWorkoutId: string | null,
) {
  if (!sourceWorkoutId) return;
  const [source] = await tx
    .select({ id: workouts.id, gymId: workouts.gymId, isBenchmark: workouts.isBenchmark })
    .from(workouts)
    .where(eq(workouts.id, sourceWorkoutId))
    .limit(1);
  if (!source) throw new Error("Source Workout not found");
  if (source.gymId !== gymId && !(source.gymId === null && source.isBenchmark)) {
    throw new Error("Source Workout not found");
  }
}

/** Which of a Class Session's Segments to write: replace one, or add another. */
export type SegmentTarget = number | "append";

async function getSegmentsInTransaction(tx: Transaction, classSessionId: string) {
  return tx
    .select({
      id: programmedWorkouts.id,
      segmentIndex: programmedWorkouts.segmentIndex,
      workout: programmedWorkouts.workout,
    })
    .from(programmedWorkouts)
    .where(eq(programmedWorkouts.classSessionId, classSessionId))
    .orderBy(asc(programmedWorkouts.segmentIndex));
}

/**
 * Sessions in one gym-day can hold different numbers of Segments, so a target
 * past the end of a shorter session adds to it rather than leaving a gap.
 */
function resolveSegmentIndex(target: SegmentTarget, segmentCount: number): number {
  const segmentIndex = target === "append" ? segmentCount : Math.min(target, segmentCount);
  if (segmentIndex >= MAX_SEGMENTS) {
    throw new Error(`A Class Session has at most ${MAX_SEGMENTS} Segments`);
  }
  return segmentIndex;
}

async function materialiseForReservationsInTransaction(
  tx: Transaction,
  gymId: string,
  session: TargetSession,
  segmentIndex: number,
  programmedWorkout: Workout,
) {
  const sessionReservations = await tx
    .select({ id: reservations.id, athleteId: reservations.athleteId })
    .from(reservations)
    .where(eq(reservations.classSessionId, session.id));
  for (const reservation of sessionReservations) {
    await materialiseAssignedWorkout(tx, {
      reservationId: reservation.id,
      athleteId: reservation.athleteId,
      gymId,
      localDate: session.localDate,
      segmentIndex,
      programmedWorkout,
    });
  }
}

async function persistGymDayInTransaction(
  tx: Transaction,
  gymId: string,
  athleteId: string,
  sessions: readonly TargetSession[],
  workout: Workout,
  sourceWorkoutId: string | null,
  target: SegmentTarget,
): Promise<string[]> {
  const ids: string[] = [];
  for (const session of sessions) {
    const segments = await getSegmentsInTransaction(tx, session.id);
    const segmentIndex = resolveSegmentIndex(target, segments.length);
    const id = newId("programmed_workout");
    const [stored] = await tx
      .insert(programmedWorkouts)
      .values({
        id,
        classSessionId: session.id,
        segmentIndex,
        workout,
        sourceWorkoutId,
        programmedByAthleteId: athleteId,
      })
      .onConflictDoUpdate({
        target: [programmedWorkouts.classSessionId, programmedWorkouts.segmentIndex],
        set: {
          workout,
          sourceWorkoutId,
          programmedByAthleteId: athleteId,
          updatedAt: new Date(),
        },
      })
      .returning({ id: programmedWorkouts.id });
    ids.push(stored.id);
    await materialiseForReservationsInTransaction(tx, gymId, session, segmentIndex, workout);
  }
  return ids;
}

/** Transaction-aware core exposed for deterministic concurrency regression tests. */
export async function programGymDayInTransaction(
  tx: Transaction,
  gymId: string,
  athleteId: string,
  localDate: string,
  rawWorkout: unknown,
  sourceWorkoutId: string | null = null,
  target: SegmentTarget = 0,
): Promise<ProgrammedWorkoutWriteResult> {
  const windowHours = await lockProgrammingGymInTransaction(
    tx,
    gymId,
    athleteId,
    "Gym not found",
  );
  const sessions = await lockTargetSessionsInTransaction(
    tx,
    gymId,
    { localDate },
    "No Class Sessions found",
  );
  const recoveringMuscles = await deriveRecoveryMusclesInTransaction(
    tx,
    gymId,
    sessions,
    windowHours,
  );
  const workout = parseProgrammedWorkout(rawWorkout);
  await assertSourceWorkoutExists(tx, gymId, sourceWorkoutId);
  const floorRows = await tx
    .select({
      equipment: gymEquipment.equipment,
      stationCount: gymEquipment.stationCount,
    })
    .from(gymEquipment)
    .where(eq(gymEquipment.gymId, gymId));
  const stationWarnings = await findSessionStationWarningsInTransaction(
    tx,
    sessions,
    workout,
    floorRows,
  );
  const ids = await persistGymDayInTransaction(
    tx,
    gymId,
    athleteId,
    sessions,
    workout,
    sourceWorkoutId,
    target,
  );
  return {
    programmedWorkoutIds: ids,
    recoveringMuscles: sortedMuscles(recoveringMuscles),
    warningMuscles: sortedMuscles(
      recoveringMusclesLoadedBy(workout, recoveringMuscles),
    ),
    stationWarnings,
  };
}

export async function programGymDay(
  gymId: string,
  athleteId: string,
  localDate: string,
  rawWorkout: unknown,
  sourceWorkoutId: string | null = null,
  target: SegmentTarget = 0,
): Promise<ProgrammedWorkoutWriteResult> {
  return db.transaction((tx) =>
    programGymDayInTransaction(
      tx,
      gymId,
      athleteId,
      localDate,
      rawWorkout,
      sourceWorkoutId,
      target,
    ),
  );
}

export async function programGymDayFromSource(
  gymId: string,
  athleteId: string,
  localDate: string,
  sourceWorkoutId: string,
  rawWorkout?: unknown,
  target: SegmentTarget = 0,
): Promise<ProgrammedWorkoutWriteResult> {
  return db.transaction(async (tx) => {
    await lockProgrammingGymInTransaction(tx, gymId, athleteId, "Gym not found");
    const [source] = await tx
      .select()
      .from(workouts)
      .where(eq(workouts.id, sourceWorkoutId))
      .limit(1);
    if (
      !source ||
      (source.gymId !== gymId && !(source.gymId === null && source.isBenchmark))
    ) {
      throw new Error("Source Workout not found");
    }
    return programGymDayInTransaction(
      tx,
      gymId,
      athleteId,
      localDate,
      toProgrammedSourceWorkout(
        (rawWorkout as Workout | undefined) ?? rowToWorkout(source),
      ),
      sourceWorkoutId,
      target,
    );
  });
}

export async function generateProgrammedWorkoutForGymDay(
  gymId: string,
  athleteId: string,
  localDate: string,
  options: ProgramOptions,
  target: SegmentTarget = 0,
): Promise<ProgrammedWorkoutWriteResult> {
  return db.transaction(async (tx) => {
    const windowHours = await lockProgrammingGymInTransaction(
      tx,
      gymId,
      athleteId,
      "Gym not found",
    );
    const sessions = await lockTargetSessionsInTransaction(
      tx,
      gymId,
      { localDate },
      "No Class Sessions found",
    );
    const recoveringMuscles = await deriveRecoveryMusclesInTransaction(
      tx,
      gymId,
      sessions,
      windowHours,
    );
    const floorRows = await tx
      .select()
      .from(gymEquipment)
      .where(eq(gymEquipment.gymId, gymId));
    const otherSegments: Workout[] = [];
    for (const session of sessions) {
      const segments = await getSegmentsInTransaction(tx, session.id);
      const replaced = resolveSegmentIndex(target, segments.length);
      otherSegments.push(
        ...segments
          .filter(({ segmentIndex }) => segmentIndex !== replaced)
          .map(({ workout: segment }) => segment),
      );
    }
    const workout = parseProgrammedWorkout(
      programWorkout(
        {
          floor: {
            availableEquipment: new Set(
              floorRows.map(({ equipment }) => equipment as Equipment),
            ),
            stationCounts: Object.fromEntries(
              floorRows
                .filter(({ stationCount }) => stationCount !== null)
                .map(({ equipment, stationCount }) => [equipment, stationCount!]),
            ),
          },
          avoidedMuscles: recoveringMuscles,
        },
        { ...options, otherSegments },
      ),
    );
    const ids = await persistGymDayInTransaction(
      tx,
      gymId,
      athleteId,
      sessions,
      workout,
      null,
      target,
    );
    const stationWarnings = await findSessionStationWarningsInTransaction(
      tx,
      sessions,
      workout,
      floorRows,
    );
    return {
      programmedWorkoutIds: ids,
      recoveringMuscles: sortedMuscles(recoveringMuscles),
      warningMuscles: sortedMuscles(
        recoveringMusclesLoadedBy(workout, recoveringMuscles),
      ),
      stationWarnings,
    };
  });
}

export async function updateProgrammedWorkoutForSession(
  classSessionId: string,
  athleteId: string,
  programmedWorkoutId: string,
  rawWorkout: unknown,
): Promise<ProgrammedWorkoutWriteResult> {
  return db.transaction(async (tx) => {
    const [candidate] = await tx
      .select({ gymId: gymClasses.gymId })
      .from(classSessions)
      .innerJoin(gymClasses, eq(gymClasses.id, classSessions.classId))
      .where(eq(classSessions.id, classSessionId))
      .limit(1);
    if (!candidate) throw new Error("Class Session not found");
    const windowHours = await lockProgrammingGymInTransaction(
      tx,
      candidate.gymId,
      athleteId,
      "Class Session not found",
    );
    const [session] = await lockTargetSessionsInTransaction(
      tx,
      candidate.gymId,
      { classSessionId },
      "Class Session not found",
    );
    const recoveringMuscles = await deriveRecoveryMusclesInTransaction(
      tx,
      candidate.gymId,
      [session],
      windowHours,
    );
    const workout = parseProgrammedWorkout(rawWorkout);
    const floorRows = await tx
      .select({
        equipment: gymEquipment.equipment,
        stationCount: gymEquipment.stationCount,
      })
      .from(gymEquipment)
      .where(eq(gymEquipment.gymId, candidate.gymId));
    const stationWarnings = await findSessionStationWarningsInTransaction(
      tx,
      [session],
      workout,
      floorRows,
    );

    const [updated] = await tx
      .update(programmedWorkouts)
      .set({ workout, programmedByAthleteId: athleteId, updatedAt: new Date() })
      .where(
        and(
          eq(programmedWorkouts.classSessionId, classSessionId),
          eq(programmedWorkouts.id, programmedWorkoutId),
        ),
      )
      .returning({ id: programmedWorkouts.id, segmentIndex: programmedWorkouts.segmentIndex });
    if (!updated) throw new Error("Programmed Workout not found");
    await materialiseForReservationsInTransaction(
      tx,
      candidate.gymId,
      session,
      updated.segmentIndex,
      workout,
    );
    return {
      programmedWorkoutIds: [updated.id],
      recoveringMuscles: sortedMuscles(recoveringMuscles),
      warningMuscles: sortedMuscles(
        recoveringMusclesLoadedBy(workout, recoveringMuscles),
      ),
      stationWarnings,
    };
  });
}

/**
 * Take one Segment out of a Class Session, along with every athlete's version of
 * it, and close the gap it leaves. Refused once anyone has logged it.
 */
export async function removeProgrammedSegmentForSession(
  classSessionId: string,
  athleteId: string,
  programmedWorkoutId: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [candidate] = await tx
      .select({ gymId: gymClasses.gymId })
      .from(classSessions)
      .innerJoin(gymClasses, eq(gymClasses.id, classSessions.classId))
      .where(eq(classSessions.id, classSessionId))
      .limit(1);
    if (!candidate) throw new Error("Class Session not found");
    await lockProgrammingGymInTransaction(
      tx,
      candidate.gymId,
      athleteId,
      "Class Session not found",
    );
    await lockTargetSessionsInTransaction(
      tx,
      candidate.gymId,
      { classSessionId },
      "Class Session not found",
    );
    const segments = await getSegmentsInTransaction(tx, classSessionId);
    const removed = segments.find(({ id }) => id === programmedWorkoutId);
    if (!removed) throw new Error("Programmed Workout not found");
    const { segmentIndex } = removed;
    if (segments.length === 1) throw new Error("A Class Session keeps at least one Segment");

    const assigned = await tx
      .select({
        id: assignedWorkouts.id,
        segmentIndex: assignedWorkouts.segmentIndex,
        resultId: workoutResults.id,
      })
      .from(assignedWorkouts)
      .innerJoin(reservations, eq(reservations.id, assignedWorkouts.reservationId))
      .leftJoin(workoutResults, eq(workoutResults.assignedWorkoutId, assignedWorkouts.id))
      .where(eq(reservations.classSessionId, classSessionId))
      .orderBy(asc(assignedWorkouts.segmentIndex))
      .for("update", { of: assignedWorkouts });
    const versions = assigned.filter((row) => row.segmentIndex === segmentIndex);
    if (versions.some(({ resultId }) => resultId !== null)) {
      throw new Error("A logged Segment cannot be removed");
    }

    await tx.delete(programmedWorkouts).where(eq(programmedWorkouts.id, removed.id));
    if (versions.length > 0) {
      await tx.delete(assignedWorkouts).where(
        inArray(
          assignedWorkouts.id,
          versions.map(({ id }) => id),
        ),
      );
    }
    // Lowest first: each row moves into a position that has just been vacated.
    for (const row of segments.filter((segment) => segment.segmentIndex > segmentIndex)) {
      await tx
        .update(programmedWorkouts)
        .set({ segmentIndex: row.segmentIndex - 1 })
        .where(eq(programmedWorkouts.id, row.id));
    }
    for (const row of assigned.filter((entry) => entry.segmentIndex > segmentIndex)) {
      await tx
        .update(assignedWorkouts)
        .set({ segmentIndex: row.segmentIndex - 1 })
        .where(eq(assignedWorkouts.id, row.id));
    }
  });
}
