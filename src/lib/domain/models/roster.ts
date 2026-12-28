import type { AssignedWorkout } from "./assigned-workout";
import type { Impediment } from "./impediment";
import type { Workout } from "./workout";
import type {
  RosterMovementDiff,
  ScalingPattern,
} from "../personalisation/assigned-workout-diff";

export interface RosterSegment {
  assignedWorkout: AssignedWorkout | null;
  diffs: RosterMovementDiff[];
}

export interface RosterAthlete {
  athleteId: string;
  athleteName: string;
  /** Lined up with the session's Programmed Workouts. */
  segments: RosterSegment[];
  activeImpediments: Impediment[];
}

export interface ClassSessionRoster {
  classSessionId: string;
  programmedWorkouts: Workout[];
  athletes: RosterAthlete[];
  scalingPatterns: ScalingPattern[];
}
