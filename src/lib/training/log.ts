import { isDeepStrictEqual } from "node:util";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  assignedWorkouts,
  classSessions,
  oneRepMaxes,
  personalRecords,
  programmedWorkouts,
  reservations,
  workoutResults,
  workouts,
} from "@/lib/db/schema";
import { resultToRow, rowToResult, workoutToRow } from "@/lib/db/mappers";
import { newId } from "@/lib/ids";
import {
  assignedWorkoutResultSchema,
  editResultSchema,
  logResultSchema,
  pastWorkoutSchema,
} from "@/lib/validation";
import { buildPastWorkoutLog, pastWorkoutPeakLoad } from "./past-workout";
import { lockAthlete, rebuildRecordsForResult } from "./result-records";
import { ScoreType, type Workout } from "@/lib/domain/models/workout";
import type { PersonalRecord, WorkoutResult } from "@/lib/domain/models/workout-result";

type Db = typeof db;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Persist a workout so results can reference it. Safe to call repeatedly.
 * Benchmarks are shared by everyone, so an athlete's workout is never stored as one.
 */
export async function upsertWorkout(
  workout: Workout,
  athleteId: string | null,
  executor: Db | Tx = db,
): Promise<string> {
  const stored = { ...workout, isBenchmark: workout.isBenchmark && athleteId === null };
  await executor
    .insert(workouts)
    .values(workoutToRow(stored, athleteId))
    .onConflictDoNothing({ target: workouts.id });
  return workout.id;
}

/**
 * Log a result and detect records — the app's core write path.
 * Auth lives in the server action; this half is independently testable.
 */
export async function logResultForAthlete(
  athleteId: string,
  raw: unknown,
  { isPastWorkout = false }: { isPastWorkout?: boolean } = {}
): Promise<{ result: WorkoutResult; prs: PersonalRecord[] }> {
  const input = logResultSchema.parse(raw);

  const result: WorkoutResult = {
    id: newId("res"),
    athleteId,
    workoutId: input.workoutId,
    sessionGroupId: input.sessionGroupId,
    performedAt: new Date(input.performedAt).toISOString(),
    scoreType: input.scoreType as WorkoutResult["scoreType"],
    timeSeconds: input.timeSeconds,
    roundsCompleted: input.roundsCompleted,
    partialReps: input.partialReps,
    peakLoad: input.peakLoad,
    totalReps: input.totalReps,
    totalCalories: input.totalCalories,
    totalDistance: input.totalDistance,
    averageHeartRate: input.averageHeartRate,
    rpe: input.rpe,
    rx: input.rx,
    scalingTier: input.scalingTier,
    movementResults: input.movementResults,
    // Past workouts are never asked, which is not the same as having nothing to say.
    loadFeedback: isPastWorkout ? undefined : (input.loadFeedback ?? []),
    isPastWorkout,
    notes: input.notes,
  };

  return db.transaction(async (tx) => {
    if (input.workout) await upsertWorkout(input.workout as Workout, athleteId, tx);
    const [existing] = await tx
      .select({ id: workouts.id })
      .from(workouts)
      .where(eq(workouts.id, input.workoutId))
      .limit(1);
    if (!existing) throw new Error("Unknown workout");
    return { result, prs: await insertResult(tx, result) };
  });
}

/** Store a new result and return the PRs it set. */
async function insertResult(tx: Tx, result: WorkoutResult): Promise<PersonalRecord[]> {
  const athlete = await lockAthlete(tx, result.athleteId);
  await tx.insert(workoutResults).values(resultToRow(result));
  const rebuilt = await rebuildRecordsForResult(tx, athlete, [result]);
  return rebuilt.filter((pr) => pr.workoutResultId === result.id);
}

/**
 * Log a workout done earlier. Its Workout is a one-off built from what was typed
 * in, so a whole-workout PR would fire every time; only movement PRs count.
 */
export async function logPastWorkoutForAthlete(athleteId: string, raw: unknown, now = new Date()) {
  const input = pastWorkoutSchema.parse(raw);
  if (new Date(input.performedAt) > now) throw new Error("A past workout cannot be in the future");
  return logResultForAthlete(athleteId, buildPastWorkoutLog(input, newId("wod")), {
    isPastWorkout: true,
  });
}

/**
 * Correct a logged result, and whatever PRs and One Rep Maxes came from it. The
 * Workout is left alone: other results, and other athletes, may share it.
 */
export async function updateResultForAthlete(
  athleteId: string,
  resultId: string,
  raw: unknown,
  now = new Date(),
): Promise<{ result: WorkoutResult; prs: PersonalRecord[] }> {
  const input = editResultSchema.parse(raw);
  return db.transaction(async (tx) => {
    const athlete = await lockAthlete(tx, athleteId);
    const current = await getOwnResult(tx, athleteId, resultId);
    if (!current) throw new Error("Result not found");

    const performedAt = new Date(input.performedAt).toISOString();
    if (performedAt !== current.performedAt) await assertPerformedAt(tx, current, performedAt, now);
    await assertKnownMovements(tx, current, input.movementResults);
    if (current.isPastWorkout && input.movementResults.length === 0) {
      throw new Error("A past workout needs at least one Movement");
    }

    const result: WorkoutResult = {
      ...current,
      performedAt,
      timeSeconds: input.timeSeconds,
      roundsCompleted: input.roundsCompleted,
      partialReps: input.partialReps,
      peakLoad: input.peakLoad,
      totalReps: input.totalReps,
      totalCalories: input.totalCalories,
      totalDistance: input.totalDistance,
      averageHeartRate: input.averageHeartRate,
      rpe: input.rpe,
      rx: input.rx,
      scalingTier: input.scalingTier,
      movementResults: input.movementResults,
      loadFeedback: input.loadFeedback ?? current.loadFeedback,
      notes: input.notes,
    };
    if (current.isPastWorkout && current.scoreType === ScoreType.Load) {
      result.peakLoad = pastWorkoutPeakLoad(input.movementResults) || undefined;
    }

    await tx.update(workoutResults).set(resultToRow(result)).where(eq(workoutResults.id, resultId));
    if (!affectsRecords(current, result)) return { result, prs: [] };

    const before = await tx
      .select({ referenceId: personalRecords.referenceId, value: personalRecords.value })
      .from(personalRecords)
      .where(eq(personalRecords.workoutResultId, resultId));
    const rebuilt = await rebuildRecordsForResult(tx, athlete, [current, result]);
    const isNew = (pr: PersonalRecord) =>
      !before.some(({ referenceId, value }) => referenceId === pr.referenceId && Number(value) === pr.value);
    return { result, prs: rebuilt.filter((pr) => pr.workoutResultId === resultId && isNew(pr)) };
  });
}

/** Remove a result along with everything it set, so a mistyped entry leaves nothing behind. */
export async function deleteResultForAthlete(athleteId: string, resultId: string): Promise<void> {
  await db.transaction(async (tx) => {
    if (!(await getOwnResult(tx, athleteId, resultId))) return;
    const athlete = await lockAthlete(tx, athleteId);
    // Read again under the lock, in case an edit got there first.
    const result = await getOwnResult(tx, athleteId, resultId);
    if (!result) return;
    // First, while the link still exists: deleting the result would only clear it.
    await tx.delete(personalRecords).where(eq(personalRecords.workoutResultId, resultId));
    await tx.delete(oneRepMaxes).where(eq(oneRepMaxes.workoutResultId, resultId));
    await tx.delete(workoutResults).where(eq(workoutResults.id, resultId));
    await rebuildRecordsForResult(tx, athlete, [result]);
  });
}

async function getOwnResult(tx: Tx, athleteId: string, resultId: string): Promise<WorkoutResult | undefined> {
  const [row] = await tx
    .select()
    .from(workoutResults)
    .where(and(eq(workoutResults.id, resultId), eq(workoutResults.athleteId, athleteId)))
    .limit(1);
  return row ? rowToResult(row) : undefined;
}

async function assertPerformedAt(tx: Tx, result: WorkoutResult, performedAt: string, now: Date) {
  if (new Date(performedAt) > now) throw new Error("A result cannot be in the future");
  if (!result.classSessionId) return;
  const [session] = await tx
    .select({ startsAt: classSessions.startsAt })
    .from(classSessions)
    .where(eq(classSessions.id, result.classSessionId))
    .limit(1);
  if (session && new Date(performedAt) < session.startsAt) {
    throw new Error("A Class result cannot be before the Session starts");
  }
}

/** Checked against the result's own Workout: its Assigned Workout may be gone by now. */
async function assertKnownMovements(
  tx: Tx,
  current: WorkoutResult,
  movementResults: WorkoutResult["movementResults"],
) {
  const [workout] = await tx
    .select({ movements: workouts.movements })
    .from(workouts)
    .where(eq(workouts.id, current.workoutId))
    .limit(1);
  const known = new Set(
    [...(workout?.movements ?? []), ...current.movementResults].map(({ movementId }) => movementId),
  );
  if (movementResults.some(({ movementId }) => !known.has(movementId))) {
    throw new Error("Result contains a Movement outside its Workout");
  }
}

/** False for a change of notes or RPE, which leaves every record exactly as it was. */
function affectsRecords(before: WorkoutResult, after: WorkoutResult): boolean {
  const relevant = (result: WorkoutResult) => [
    result.performedAt,
    result.timeSeconds,
    result.roundsCompleted,
    result.partialReps,
    result.peakLoad,
    result.totalReps,
    result.totalCalories,
    result.totalDistance,
    result.loadFeedback ?? [],
    result.movementResults.map(({ movementId, load, reps }) => [movementId, load, reps]),
  ];
  return !isDeepStrictEqual(relevant(before), relevant(after));
}

/** Log exactly the Assigned Workout, for one Segment, owned by this athlete's Class Reservation. */
export async function logAssignedWorkoutResultForAthlete(
  classSessionId: string,
  athleteId: string,
  raw: unknown,
  now = new Date(),
) {
  const input = assignedWorkoutResultSchema.parse(raw);
  return db.transaction(async (tx) => {
    const [session] = await tx
      .select({
        id: classSessions.id,
        startsAt: classSessions.startsAt,
        cancelledAt: classSessions.cancelledAt,
      })
      .from(classSessions)
      .where(eq(classSessions.id, classSessionId))
      .limit(1)
      .for("update");
    if (!session) throw new Error("Class Session not found");
    if (session.cancelledAt) throw new Error("A canceled Class Session cannot be logged");
    const [context] = await tx
      .select({
        reservationId: reservations.id,
        assignedWorkoutId: assignedWorkouts.id,
        assignedWorkout: assignedWorkouts.workout,
        sourceWorkoutId: programmedWorkouts.sourceWorkoutId,
      })
      .from(reservations)
      .innerJoin(assignedWorkouts, eq(assignedWorkouts.reservationId, reservations.id))
      .leftJoin(
        programmedWorkouts,
        and(
          eq(programmedWorkouts.classSessionId, reservations.classSessionId),
          eq(programmedWorkouts.segmentIndex, assignedWorkouts.segmentIndex),
        ),
      )
      .where(
        and(
          eq(reservations.classSessionId, classSessionId),
          eq(reservations.athleteId, athleteId),
          eq(assignedWorkouts.id, input.assignedWorkoutId),
        ),
      )
      .limit(1)
      .for("update", { of: [reservations, assignedWorkouts] });
    if (!context) throw new Error("Assigned Workout not found");
    if (new Date(input.performedAt) < session.startsAt) {
      throw new Error("A Class result cannot be logged before the Session starts");
    }
    if (new Date(input.performedAt) > now) {
      throw new Error("A Class result cannot be logged in the future");
    }
    if (input.scoreType !== context.assignedWorkout.scoreType) {
      throw new Error("Result score type does not match the Assigned Workout");
    }
    const assignedMovementIds = new Set(context.assignedWorkout.movements.map(({ movementId }) => movementId));
    if (input.movementResults.some(({ movementId }) => !assignedMovementIds.has(movementId))) {
      throw new Error("Result contains a Movement outside the Assigned Workout");
    }

    const result: WorkoutResult = {
      id: newId("res"),
      athleteId,
      workoutId: context.assignedWorkoutId,
      assignedWorkoutId: context.assignedWorkoutId,
      sourceWorkoutId: context.sourceWorkoutId ?? undefined,
      classSessionId,
      performedAt: new Date(input.performedAt).toISOString(),
      scoreType: context.assignedWorkout.scoreType,
      timeSeconds: input.timeSeconds,
      roundsCompleted: input.roundsCompleted,
      partialReps: input.partialReps,
      peakLoad: input.peakLoad,
      totalReps: input.totalReps,
      totalCalories: input.totalCalories,
      totalDistance: input.totalDistance,
      averageHeartRate: input.averageHeartRate,
      rpe: input.rpe,
      rx: input.rx,
      scalingTier: input.scalingTier,
      movementResults: input.movementResults,
      loadFeedback: input.loadFeedback ?? [],
      isPastWorkout: false,
      notes: input.notes,
    };
    return { result, prs: await insertResult(tx, result) };
  });
}
