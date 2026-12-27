import {
  WorkoutFormat,
  type MovementPrescription,
  type Workout,
} from "./models/workout";
import { getMovement } from "./movements/library";

export interface IntervalTiming {
  rounds: number;
  /** Seconds. */
  workInterval: number;
  /** Seconds. */
  restInterval: number;
}

/** Named interval sessions. Each only fills in an Interval workout; none is a format. */
export enum IntervalPreset {
  Norwegian4x4 = "norwegian_4x4",
}

export const DEFAULT_INTERVAL: IntervalTiming = {
  rounds: 5,
  workInterval: 60,
  restInterval: 60,
};

export const NORWEGIAN_4X4: IntervalTiming = {
  rounds: 4,
  workInterval: 240,
  restInterval: 180,
};

export const NORWEGIAN_4X4_DESCRIPTION =
  "Hard, steady effort in every work interval: about 85–95% of max heart rate. Keep moving easily between rounds.";

/** Movements that can hold a hard aerobic effort for minutes at a time. */
const SUSTAINED_CARDIO_IDS = new Set([
  "run",
  "row",
  "bike_erg",
  "assault_bike",
  "ski_erg",
]);

export function isSustainedCardio(movementId: string): boolean {
  return SUSTAINED_CARDIO_IDS.has(movementId);
}

export function intervalDefaults(preset?: IntervalPreset | string): IntervalTiming {
  return preset === IntervalPreset.Norwegian4x4 ? NORWEGIAN_4X4 : DEFAULT_INTERVAL;
}

/** Whole minutes, counting the rest after every round. */
export function intervalMinutes({
  rounds,
  workInterval,
  restInterval,
}: IntervalTiming): number {
  return Math.ceil((rounds * (workInterval + restInterval)) / 60);
}

export function isNorwegian4x4(
  workout: Pick<Workout, "format" | "movements"> & Partial<IntervalTiming>,
): boolean {
  return (
    workout.format === WorkoutFormat.Interval &&
    workout.rounds === NORWEGIAN_4X4.rounds &&
    workout.workInterval === NORWEGIAN_4X4.workInterval &&
    workout.restInterval === NORWEGIAN_4X4.restInterval &&
    workout.movements.length > 0 &&
    workout.movements.every(({ movementId }) => isSustainedCardio(movementId))
  );
}

/**
 * Whether a line's only target is to keep going for the whole work interval.
 * Holds like a plank are always timed, so a matching duration says nothing there.
 */
export function fillsWorkInterval(
  workout: Pick<Workout, "format" | "workInterval">,
  prescription: MovementPrescription,
): boolean {
  return (
    workout.format === WorkoutFormat.Interval &&
    prescription.duration !== undefined &&
    prescription.duration === workout.workInterval &&
    prescription.reps === undefined &&
    prescription.distance === undefined &&
    prescription.calories === undefined &&
    getMovement(prescription.movementId)?.loadType !== "duration"
  );
}

export function asTimedEffort(
  prescription: MovementPrescription,
  duration: number,
): MovementPrescription {
  const {
    reps: _reps,
    distance: _distance,
    calories: _calories,
    ...rest
  } = prescription;
  return { ...rest, duration };
}

/** A movement replacing a timed effort is done for the same time. */
export function keepTimedEffort(
  workout: Pick<Workout, "format" | "workInterval">,
  original: MovementPrescription,
  replacement: MovementPrescription,
): MovementPrescription {
  return fillsWorkInterval(workout, original)
    ? asTimedEffort(replacement, original.duration!)
    : replacement;
}
