import { getMovementOrThrow } from "@/lib/domain/movements";
import { ScoreType, WorkoutFormat, type Workout } from "@/lib/domain/models/workout";
import { formatWorkoutName } from "@/lib/domain/programming/program-workout";
import { IntervalPreset } from "@/lib/domain/intervals";
import type { LogResultInput, PastWorkoutInput } from "@/lib/validation";

/** The questions besides movements that each format asks when logged after the fact. */
export type PastWorkoutField =
  | "timeCap"
  | "rounds"
  | "emomMinutes"
  | "workInterval"
  | "restInterval";

export const PAST_WORKOUT_FORMATS: Record<
  WorkoutFormat,
  { fields: PastWorkoutField[]; scoreType: ScoreType }
> = {
  [WorkoutFormat.AMRAP]: { fields: ["timeCap"], scoreType: ScoreType.RoundsAndReps },
  [WorkoutFormat.EMOM]: { fields: ["emomMinutes"], scoreType: ScoreType.None },
  [WorkoutFormat.ForTime]: { fields: ["timeCap"], scoreType: ScoreType.Time },
  [WorkoutFormat.RoundsForTime]: { fields: ["rounds", "timeCap"], scoreType: ScoreType.Time },
  [WorkoutFormat.Tabata]: {
    fields: ["rounds", "workInterval", "restInterval"],
    scoreType: ScoreType.Reps,
  },
  [WorkoutFormat.Interval]: {
    fields: ["rounds", "workInterval", "restInterval"],
    scoreType: ScoreType.Reps,
  },
  /** Scored from the heaviest set logged, so there is nothing extra to ask. */
  [WorkoutFormat.Strength]: { fields: [], scoreType: ScoreType.Load },
  [WorkoutFormat.Chipper]: { fields: ["timeCap"], scoreType: ScoreType.Time },
  [WorkoutFormat.Ladder]: { fields: ["timeCap"], scoreType: ScoreType.Time },
  [WorkoutFormat.Cardio]: { fields: [], scoreType: ScoreType.Cardio },
};

/** A 4x4 is judged on completing it, RPE and notes, so it takes no score. */
export function pastWorkoutScoreType(
  format: WorkoutFormat,
  preset?: IntervalPreset | string,
): ScoreType {
  return format === WorkoutFormat.Interval && preset === IntervalPreset.Norwegian4x4
    ? ScoreType.None
    : PAST_WORKOUT_FORMATS[format].scoreType;
}

/** Turn what the athlete typed in into a one-off Workout and the result logged against it. */
export function buildPastWorkoutLog(input: PastWorkoutInput, workoutId: string): LogResultInput {
  const { timeCap, rounds, emomMinutes, workInterval, restInterval, intervalPreset, ...result } =
    input;
  const answers = { timeCap, rounds, emomMinutes, workInterval, restInterval };
  const format = input.format as WorkoutFormat;
  const { fields } = PAST_WORKOUT_FORMATS[format];
  const formatScoreType = pastWorkoutScoreType(format, intervalPreset);

  const peakLoad = Math.max(0, ...input.movementResults.map(({ load }) => load ?? 0));
  const unloadedStrength = formatScoreType === ScoreType.Load && peakLoad === 0;
  const scoreType = unloadedStrength ? ScoreType.None : formatScoreType;

  const movements = [...new Set(input.movementResults.map(({ movementId }) => movementId))].map(
    getMovementOrThrow,
  );
  const workout: Workout = {
    id: workoutId,
    name: formatWorkoutName(
      { format, movements: input.movementResults, rounds, workInterval, restInterval },
      movements,
    ),
    format,
    movements: input.movementResults.map(({ rx: _rx, sets, ...quantity }) => ({
      ...quantity,
      notes: format === WorkoutFormat.Strength && sets ? `${sets} sets` : undefined,
    })),
    ...Object.fromEntries(fields.map((field) => [field, answers[field]])),
    scoreType,
    isBenchmark: false,
  };

  return {
    ...result,
    workout,
    workoutId,
    scoreType,
    peakLoad: scoreType === ScoreType.Load ? Math.round(peakLoad) : undefined,
  };
}
