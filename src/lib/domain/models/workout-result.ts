import type { LoadFeedback } from "../strength/one-rep-max";
import { ScoreType, type HeartRateZone } from "./workout";

/**
 * A logged result from completing a workout.
 */
export interface WorkoutResult {
  id: string;
  /** Athlete who performed the workout */
  athleteId: string;
  /** Workout that was performed */
  workoutId: string;
  /** Assigned Workout actually performed for a Class result. */
  assignedWorkoutId?: string;
  /** Source identity snapshotted when a Class result is logged. */
  sourceWorkoutId?: string;
  /** Class context snapshotted when a Class result is logged. */
  classSessionId?: string;
  /** Shared by the results of one solo session's Segments. */
  sessionGroupId?: string;
  /** When the workout was performed (ISO date string) */
  performedAt: string;
  /** The score type that was used */
  scoreType: ScoreType;
  /** Time in seconds (for ForTime / RoundsForTime / Chipper) */
  timeSeconds?: number;
  /** Rounds completed (for AMRAP) */
  roundsCompleted?: number;
  /** Reps in the partial round (for AMRAP) */
  partialReps?: number;
  /** Peak load achieved in lbs (for Strength) */
  peakLoad?: number;
  /** Total reps (for Tabata or rep-based scoring) */
  totalReps?: number;
  /** Calories (for calorie-based scoring) */
  totalCalories?: number;
  /** Distance in meters (for distance-based scoring) */
  totalDistance?: number;
  /** Average heart rate in bpm (for cardio) */
  averageHeartRate?: number;
  /** Rate of Perceived Exertion (1-10 scale) */
  rpe?: number;
  /** Whether the workout was completed as prescribed */
  rx: boolean;
  /** The scaling tier used, if applicable */
  scalingTier?: string;
  /** Per-movement results for detailed tracking */
  movementResults: MovementResult[];
  /** "Too light / just right / too heavy"; undefined when it was never asked. */
  loadFeedback?: MovementLoadFeedback[];
  /** Logged through "Log past workout"; undefined on results from before this was kept. */
  isPastWorkout?: boolean;
  /** Free-form notes */
  notes?: string;
}

export interface MovementLoadFeedback {
  movementId: string;
  feedback: LoadFeedback;
}

/**
 * One logged line of a movement. A movement repeats when its load or reps changed
 * between sets.
 */
export interface MovementResult {
  /** The movement ID that was actually performed (may differ from prescription if scaled) */
  movementId: string;
  /** Load used in lbs */
  load?: number;
  /** Times this line was performed: strength sets, or rounds of a conditioning workout. */
  sets?: number;
  /** Reps completed per set */
  reps?: number;
  /** Calories per set */
  calories?: number;
  /** Distance in meters per set */
  distance?: number;
  /** Duration in seconds per set */
  duration?: number;
  /** Heart Rate Zone aimed for (cardio only) */
  heartRateZone?: HeartRateZone;
  /** Whether this specific movement was performed as prescribed */
  rx: boolean;
}

/**
 * A personal record for a specific movement or workout.
 */
export interface PersonalRecord {
  id: string;
  athleteId: string;
  /** What the PR is for -- a movement ID or workout ID */
  referenceId: string;
  /** Whether this is a movement PR or a workout PR */
  referenceType: "movement" | "workout";
  /** Category of PR (e.g., "1rm", "3rm", "max_reps", "fastest_time") */
  category: PRCategory;
  /** The numeric value of the record */
  value: number;
  /** Unit for the value */
  unit: PRUnit;
  /** When this PR was set */
  achievedAt: string;
  /** The workout result ID that produced this PR, if applicable */
  workoutResultId?: string;
  /** Previous value (for tracking improvement) */
  previousValue?: number;
}

export type PRCategory =
  | "1rm"
  | "3rm"
  | "5rm"
  | "max_reps"
  | "max_unbroken"
  | "fastest_time"
  | "most_rounds"
  | "heaviest_load";

export type PRUnit = "lbs" | "kg" | "seconds" | "reps" | "rounds_reps" | "meters" | "calories";

/**
 * Helper to create a new workout result.
 */
export function createWorkoutResult(
  athleteId: string,
  workoutId: string,
  scoreType: ScoreType,
  rx: boolean
): WorkoutResult {
  return {
    id: `result_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    athleteId,
    workoutId,
    performedAt: new Date().toISOString(),
    scoreType,
    rx,
    movementResults: [],
  };
}
