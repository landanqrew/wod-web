import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "../db";
import { assignedWorkouts, reservations, workoutResults } from "../db/schema";
import type { AssignedWorkout } from "../domain/models/assigned-workout";
import { hydrateWorkout } from "./training";

export type AssignedSegment = AssignedWorkout & { resultLogged: boolean };

/** The athlete's Assigned Workouts for one Class Session, in Segment order. */
export async function getAssignedWorkoutsForAthlete(
  classSessionId: string,
  athleteId: string,
): Promise<AssignedSegment[]> {
  const [reservation] = await db
    .select({ id: reservations.id })
    .from(reservations)
    .where(
      and(
        eq(reservations.classSessionId, classSessionId),
        eq(reservations.athleteId, athleteId),
      ),
    )
    .limit(1);
  if (!reservation) throw new Error("Class Session not found");

  const rows = await db
    .select({ assigned: assignedWorkouts, resultId: workoutResults.id })
    .from(assignedWorkouts)
    .leftJoin(workoutResults, eq(workoutResults.assignedWorkoutId, assignedWorkouts.id))
    .where(eq(assignedWorkouts.reservationId, reservation.id))
    .orderBy(asc(assignedWorkouts.segmentIndex));
  return rows.map(({ assigned, resultId }) => ({
    ...assigned,
    workout: hydrateWorkout(assigned.workout),
    resultLogged: resultId !== null,
  }));
}
