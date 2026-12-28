import { and, eq } from "drizzle-orm";
import { db } from "../src/lib/db";
import { assignedWorkouts, programmedWorkouts, reservations } from "../src/lib/db/schema";
import { getAssignedWorkoutsForAthlete } from "../src/lib/data/assigned-workout";
import { getProgrammedWorkoutsForSession } from "../src/lib/data/programmed-workout";

/** The only Segment of a Class Session programmed with one workout; null when there is none. */
export async function getAssignedWorkoutForAthlete(classSessionId: string, athleteId: string) {
  return (await getAssignedWorkoutsForAthlete(classSessionId, athleteId))[0] ?? null;
}

/** The only Segment of a Class Session programmed with one workout; null when there is none. */
export async function getProgrammedWorkoutForSession(classSessionId: string, athleteId: string) {
  return (await getProgrammedWorkoutsForSession(classSessionId, athleteId))[0] ?? null;
}

/** Id of an athlete's Assigned Workout for one Segment; a made-up one when there is none. */
export async function assignedWorkoutId(
  classSessionId: string,
  athleteId: string,
  segmentIndex = 0,
): Promise<string> {
  const [row] = await db
    .select({ id: assignedWorkouts.id })
    .from(assignedWorkouts)
    .innerJoin(reservations, eq(reservations.id, assignedWorkouts.reservationId))
    .where(
      and(
        eq(reservations.classSessionId, classSessionId),
        eq(reservations.athleteId, athleteId),
        eq(assignedWorkouts.segmentIndex, segmentIndex),
      ),
    );
  return row?.id ?? "no_assigned_workout";
}

export async function programmedWorkoutId(
  classSessionId: string,
  segmentIndex = 0,
): Promise<string> {
  const [row] = await db
    .select({ id: programmedWorkouts.id })
    .from(programmedWorkouts)
    .where(
      and(
        eq(programmedWorkouts.classSessionId, classSessionId),
        eq(programmedWorkouts.segmentIndex, segmentIndex),
      ),
    );
  return row?.id ?? "no_programmed_workout";
}
