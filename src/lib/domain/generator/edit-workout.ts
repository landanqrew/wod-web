import { createMovementPrescription } from "@/lib/domain/prescription";
import type { Sex } from "@/lib/domain/models/athlete";
import type { Movement } from "@/lib/domain/models/movement";
import { WorkoutFormat, type MovementPrescription, type Workout } from "@/lib/domain/models/workout";
import { getMovement } from "@/lib/domain/movements";
import {
  fillsWorkInterval,
  isSustainedCardio,
  keepTimedEffort,
  NORWEGIAN_4X4_DESCRIPTION,
} from "@/lib/domain/intervals";
import { formatWorkoutName } from "@/lib/domain/programming/program-workout";

/** Replace one movement while retaining a compatible quantity and clearing stale fields. */
export function replaceWorkoutMovement(
  workout: Workout,
  index: number,
  replacement: Movement,
  sex: Sex,
): Workout {
  const current = workout.movements[index];
  if (!current) return workout;

  let next = createMovementPrescription(replacement, workout.format, sex);
  if (workout.format === WorkoutFormat.Cardio) {
    next.duration = current.duration;
    next.heartRateZone = current.heartRateZone;
  } else {
    preserveCompatibleQuantity(current, next, replacement.loadType);
  }
  const defaultLoad =
    sex === "male" ? replacement.defaultLoadMale : replacement.defaultLoadFemale;
  if (next.load === undefined && defaultLoad !== undefined) next.load = defaultLoad;
  next.notes = current.notes;
  next = keepTimedEffort(workout, current, next);

  const movements = workout.movements.map((prescription, movementIndex) =>
    movementIndex === index ? next : prescription,
  );

  return {
    ...workout,
    name: generatedWorkoutName(workout, movements),
    movements,
    description: fillsWorkInterval(workout, current)
      ? effortGuidance(workout.description, replacement.id)
      : workout.description,
  };
}

/** Heart-rate guidance only makes sense while the timed effort is cardio. */
function effortGuidance(
  description: string | undefined,
  movementId: string,
): string | undefined {
  if (description && description !== NORWEGIAN_4X4_DESCRIPTION) return description;
  return isSustainedCardio(movementId) ? NORWEGIAN_4X4_DESCRIPTION : undefined;
}

function preserveCompatibleQuantity(
  current: MovementPrescription,
  next: MovementPrescription,
  loadType: Movement["loadType"],
) {
  switch (loadType) {
    case "bodyweight":
    case "weighted":
      if (current.reps !== undefined) next.reps = current.reps;
      if (loadType === "weighted" && current.load !== undefined) {
        next.load = current.load;
      }
      break;
    case "distance":
      if (current.distance !== undefined) next.distance = current.distance;
      break;
    case "duration":
      if (current.duration !== undefined) next.duration = current.duration;
      break;
    case "calories":
      if (current.calories !== undefined) next.calories = current.calories;
      break;
  }
}

function generatedWorkoutName(
  workout: Workout,
  movements: MovementPrescription[],
): string {
  if (workout.isBenchmark) return workout.name;
  return formatWorkoutName(
    { ...workout, movements },
    movements.map(({ movement, movementId }) => ({
      name: movement?.name ?? getMovement(movementId)?.name ?? movementId,
    })),
  );
}
