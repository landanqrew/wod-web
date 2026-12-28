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
