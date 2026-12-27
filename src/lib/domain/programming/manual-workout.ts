import {
  ScoreType,
  WorkoutFormat,
  type Workout,
} from "../models/workout";
import {
  DEFAULT_INTERVAL,
  fillsWorkInterval,
  intervalMinutes,
  isNorwegian4x4,
  NORWEGIAN_4X4,
  NORWEGIAN_4X4_DESCRIPTION,
} from "../intervals";

const UNTITLED = "Untitled workout";
const NORWEGIAN_4X4_NAME = "Norwegian 4x4";

/** Keep a name we filled in honest; one the Coach typed is left alone. */
function withAutomaticName(workout: Workout): Workout {
  if (workout.name !== UNTITLED && workout.name !== NORWEGIAN_4X4_NAME) return workout;
  return { ...workout, name: isNorwegian4x4(workout) ? NORWEGIAN_4X4_NAME : UNTITLED };
}

export function changeProgrammedWorkoutFormat(
  workout: Workout,
  format: WorkoutFormat,
): Workout {
  const next = withAutomaticName({ ...workout, format });
  delete next.timeCap;
  delete next.rounds;
  delete next.workInterval;
  delete next.restInterval;
  delete next.emomMinutes;
  if (next.description === NORWEGIAN_4X4_DESCRIPTION) {
    delete next.description;
    delete next.estimatedDuration;
  }

  switch (format) {
    case WorkoutFormat.AMRAP:
      return { ...next, timeCap: 12, scoreType: ScoreType.RoundsAndReps };
    case WorkoutFormat.EMOM:
      return { ...next, emomMinutes: 12, scoreType: ScoreType.None };
    case WorkoutFormat.ForTime:
      return { ...next, timeCap: 15, scoreType: ScoreType.Time };
    case WorkoutFormat.RoundsForTime:
      return { ...next, rounds: 5, timeCap: 20, scoreType: ScoreType.Time };
    case WorkoutFormat.Tabata:
      return {
        ...next,
        rounds: 8,
        workInterval: 20,
        restInterval: 10,
        scoreType: ScoreType.Reps,
      };
    case WorkoutFormat.Interval:
      return {
        ...next,
        ...DEFAULT_INTERVAL,
        scoreType: ScoreType.None,
      };
    case WorkoutFormat.Strength:
      return { ...next, rounds: 5, scoreType: ScoreType.Load };
    case WorkoutFormat.Chipper:
      return { ...next, timeCap: 25, scoreType: ScoreType.Time };
    case WorkoutFormat.Ladder:
      return { ...next, timeCap: 15, scoreType: ScoreType.None };
    case WorkoutFormat.Cardio:
      return { ...next, scoreType: ScoreType.Cardio };
  }
}

/** Fill a draft in as a Norwegian 4x4. A run, because every Gym can host one. */
export function applyNorwegian4x4(workout: Workout): Workout {
  return withAutomaticName({
    ...changeProgrammedWorkoutFormat(workout, WorkoutFormat.Interval),
    ...NORWEGIAN_4X4,
    movements: [{ movementId: "run", duration: NORWEGIAN_4X4.workInterval }],
    description: NORWEGIAN_4X4_DESCRIPTION,
    estimatedDuration: intervalMinutes(NORWEGIAN_4X4),
  });
}

/** Change one timing field, keeping whole-interval efforts and the duration in step. */
export function updateProgrammedTiming(
  workout: Workout,
  field: "timeCap" | "rounds" | "workInterval" | "restInterval" | "emomMinutes",
  value: number,
): Workout {
  const next = { ...workout, [field]: value };
  const isTimed =
    workout.movements.length > 0 &&
    workout.movements.every((line) => fillsWorkInterval(workout, line));
  if (!isTimed) return next;

  const { rounds = 1, workInterval = 0, restInterval = 0 } = next;
  return withAutomaticName({
    ...next,
    movements: next.movements.map((line) => ({ ...line, duration: workInterval })),
    estimatedDuration: intervalMinutes({ rounds, workInterval, restInterval }),
  });
}

export function createManualProgrammedWorkout(): Workout {
  return changeProgrammedWorkoutFormat(
    {
      id: `programmed_${Date.now()}`,
      name: UNTITLED,
      format: WorkoutFormat.AMRAP,
      movements: [{ movementId: "air_squat", reps: 15 }],
      scoreType: ScoreType.RoundsAndReps,
      isBenchmark: false,
    },
    WorkoutFormat.AMRAP,
  );
}
