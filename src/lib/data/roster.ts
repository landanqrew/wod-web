import "server-only";
import { and, asc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { db } from "../db";
import {
  assignedWorkouts,
  athletes,
  classSessions,
  gymClasses,
  impediments,
  memberships,
  programmedWorkouts,
  reservations,
} from "../db/schema";
import { rowToImpediment } from "../db/mappers";
import { Sex } from "../domain/models/athlete";
import type { AssignedWorkout } from "../domain/models/assigned-workout";
import { GymPermission, membershipHasPermission, type MembershipRole } from "../domain/models/gym";
import type { ClassSessionRoster } from "../domain/models/roster";
import { diffAssignedWorkout, summariseScalingPatterns } from "../domain/personalisation";
import { hydrateWorkout } from "./training";

type RosterTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** @internal Exported so concurrency tests can hold a known database snapshot. */
export async function getClassSessionRosterInSnapshot(
  tx: RosterTransaction,
  classSessionId: string,
  requestingAthleteId: string,
): Promise<ClassSessionRoster> {
  // One snapshot keeps each Programmed Workout and every reconciled Assigned
  // Workout from opposite sides of a reprogram commit.
  const snapshotRows = await tx
    .select({
      gymId: gymClasses.gymId,
      localDate: classSessions.localDate,
      requestingRole: memberships.role,
      athleteId: athletes.id,
      athleteName: athletes.name,
      sex: athletes.sex,
    })
    .from(classSessions)
    .innerJoin(gymClasses, eq(gymClasses.id, classSessions.classId))
    .innerJoin(
      memberships,
      and(eq(memberships.gymId, gymClasses.gymId), eq(memberships.athleteId, requestingAthleteId)),
    )
    .leftJoin(reservations, eq(reservations.classSessionId, classSessions.id))
    .leftJoin(athletes, eq(athletes.id, reservations.athleteId))
    .where(eq(classSessions.id, classSessionId))
    .orderBy(asc(athletes.name), asc(athletes.id));
  const session = snapshotRows[0];
  if (!session || !membershipHasPermission(session.requestingRole as MembershipRole, GymPermission.ViewRoster)) {
    throw new Error("Gym not found");
  }

  const programmedRows = await tx
    .select({ segmentIndex: programmedWorkouts.segmentIndex, workout: programmedWorkouts.workout })
    .from(programmedWorkouts)
    .where(eq(programmedWorkouts.classSessionId, classSessionId))
    .orderBy(asc(programmedWorkouts.segmentIndex));
  const programmedSegments = programmedRows.map((row) => ({
    ...row,
    workout: hydrateWorkout(row.workout),
  }));
  const assignedRows = await tx
    .select({ athleteId: reservations.athleteId, assigned: assignedWorkouts })
    .from(assignedWorkouts)
    .innerJoin(reservations, eq(reservations.id, assignedWorkouts.reservationId))
    .where(eq(reservations.classSessionId, classSessionId));
  const reservationRows = snapshotRows.filter(
    (row): row is typeof row & { athleteId: string; athleteName: string } =>
      row.athleteId !== null && row.athleteName !== null,
  );
  const athleteIds = reservationRows.map(({ athleteId }) => athleteId);
  const impedimentRows =
    athleteIds.length === 0
      ? []
      : await tx
          .select()
          .from(impediments)
          .where(
            and(
              inArray(impediments.athleteId, athleteIds),
              lte(impediments.startDate, session.localDate),
              or(isNull(impediments.endDate), gte(impediments.endDate, session.localDate)),
            ),
          );

  const rosterAthletes = reservationRows.map((row) => {
    const segments = programmedSegments.map((programmed) => {
      const match = assignedRows.find(
        ({ athleteId, assigned }) =>
          athleteId === row.athleteId && assigned.segmentIndex === programmed.segmentIndex,
      )?.assigned;
      const assignedWorkout: AssignedWorkout | null = match
        ? { ...match, workout: hydrateWorkout(match.workout) }
        : null;
      return {
        assignedWorkout,
        diffs: assignedWorkout
          ? diffAssignedWorkout(programmed.workout, assignedWorkout, row.sex as Sex)
          : [],
      };
    });
    return {
      athleteId: row.athleteId,
      athleteName: row.athleteName,
      segments,
      activeImpediments: impedimentRows.filter(({ athleteId }) => athleteId === row.athleteId).map(rowToImpediment),
    };
  });

  return {
    classSessionId,
    programmedWorkouts: programmedSegments.map(({ workout }) => workout),
    athletes: rosterAthletes,
    scalingPatterns: summariseScalingPatterns(
      rosterAthletes.map(({ athleteId, segments }) => ({
        athleteId,
        diffs: segments.flatMap(({ diffs }) => diffs),
      })),
    ),
  };
}

export async function getClassSessionRoster(
  classSessionId: string,
  requestingAthleteId: string,
): Promise<ClassSessionRoster> {
  return db.transaction((tx) => getClassSessionRosterInSnapshot(tx, classSessionId, requestingAthleteId), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}
