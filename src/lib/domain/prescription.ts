import { Sex } from "./models/athlete";
import { DEFAULT_CARDIO_MINUTES } from "./cardio/cardio";
import { Modality } from "./models/body";
import type { Movement } from "./models/movement";
import { hasOneRepMaxModel } from "./strength/one-rep-max";

/** Strength work defaults to 5 × 5 at 75% of One Rep Max. */
export const STRENGTH_SETS = 5;
export const STRENGTH_PERCENT_OF_MAX = 75;
import {
  WorkoutFormat,
  type MovementPrescription,
} from "./models/workout";

/** Build a coherent athlete-specific prescription for a Movement and format. */
export function createMovementPrescription(
  movement: Movement,
  format: WorkoutFormat,
  sex: Sex,
): MovementPrescription {
  const prescription: MovementPrescription = {
    movementId: movement.id,
    movement,
  };
  if (format === WorkoutFormat.Cardio) {
    return { ...prescription, duration: DEFAULT_CARDIO_MINUTES * 60 };
  }
  const defaultLoad =
    sex === Sex.Male ? movement.defaultLoadMale : movement.defaultLoadFemale;

  switch (movement.loadType) {
    case "bodyweight":
      prescription.reps = getDefaultReps(format, movement);
      break;
    case "weighted":
      prescription.reps = getDefaultReps(format, movement);
      prescription.load = defaultLoad;
      break;
    case "distance":
      prescription.distance = getDefaultDistance(format);
      break;
    case "calories":
      prescription.calories = getDefaultCalories(format, sex);
      break;
    case "duration":
      prescription.duration = getDefaultDuration();
      break;
  }

  return prescription;
}

/** Build an athlete-independent prescription for a Programmed Workout. */
export function createProgrammedMovementPrescription(
  movement: Movement,
  format: WorkoutFormat,
  calorieTarget?: number,
): MovementPrescription {
  const prescription: MovementPrescription = {
    movementId: movement.id,
    movement,
  };
  if (format === WorkoutFormat.Cardio) {
    return { ...prescription, duration: DEFAULT_CARDIO_MINUTES * 60 };
  }

  switch (movement.loadType) {
    case "bodyweight":
      prescription.reps = getDefaultReps(format, movement);
      break;
    case "weighted":
      prescription.reps = getDefaultReps(format, movement);
      if (format === WorkoutFormat.Strength && hasOneRepMaxModel(movement.id)) {
        prescription.percentOfMax = STRENGTH_PERCENT_OF_MAX;
      }
      if (
        movement.defaultLoadMale !== undefined &&
        movement.defaultLoadFemale !== undefined
      ) {
        prescription.rxLoad = {
          male: movement.defaultLoadMale,
          female: movement.defaultLoadFemale,
        };
      }
      break;
    case "distance":
      prescription.distance = getDefaultDistance(format);
      break;
    case "calories":
      prescription.calories = calorieTarget ?? getProgrammedCalories(format);
      break;
    case "duration":
      prescription.duration = getDefaultDuration();
      break;
  }

  return prescription;
}

function getProgrammedCalories(format: WorkoutFormat): number {
  const base = 15;
  switch (format) {
    case WorkoutFormat.EMOM:
      return Math.round(base * 0.7);
    case WorkoutFormat.Chipper:
      return base * 2;
    default:
      return base;
  }
}

function getDefaultReps(format: WorkoutFormat, movement: Movement): number {
  switch (format) {
    case WorkoutFormat.AMRAP:
      return movement.modality === Modality.Weightlifting ? 10 : 15;
    case WorkoutFormat.EMOM:
      return movement.modality === Modality.Weightlifting ? 5 : 10;
    case WorkoutFormat.ForTime:
    case WorkoutFormat.RoundsForTime:
      return movement.modality === Modality.Weightlifting ? 10 : 15;
    case WorkoutFormat.Tabata:
      return 0;
    case WorkoutFormat.Strength:
      return 5;
    case WorkoutFormat.Chipper:
      return 30;
    case WorkoutFormat.Ladder:
      return 1;
    default:
      return 10;
  }
}

function getDefaultDistance(format: WorkoutFormat): number {
  switch (format) {
    case WorkoutFormat.AMRAP:
    case WorkoutFormat.EMOM:
      return 200;
    case WorkoutFormat.ForTime:
    case WorkoutFormat.RoundsForTime:
      return 400;
    case WorkoutFormat.Chipper:
      return 800;
    default:
      return 400;
  }
}

function getDefaultCalories(format: WorkoutFormat, sex: Sex): number {
  const base = sex === Sex.Male ? 15 : 12;
  switch (format) {
    case WorkoutFormat.EMOM:
      return Math.round(base * 0.7);
    case WorkoutFormat.Chipper:
      return base * 2;
    default:
      return base;
  }
}

function getDefaultDuration(): number {
  return 30;
}
