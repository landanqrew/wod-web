import { Sex, TrainingExperience } from "../models/athlete";
import { Equipment } from "../models/equipment";
import type { Movement } from "../models/movement";
import type { WorkoutResult } from "../models/workout-result";

/**
 * Where a One Rep Max came from (ADR-0010, ADR-0012).
 * - reported: the athlete typed it in (a tested single, or weight × reps)
 * - logged: Epley estimate from a logged set of 10 reps or fewer
 * - feedback: the previous value nudged by "too light / too heavy"
 */
export type OneRepMaxSource = "reported" | "logged" | "feedback";

export interface OneRepMaxRecord {
  movementId: string;
  /** Pounds. For dumbbell and kettlebell lifts, the weight of one implement. */
  value: number;
  source: OneRepMaxSource;
  recordedAt: string;
}

/** What the app knows about an athlete's strength. Every field is optional. */
export interface StrengthProfile {
  sex: Sex;
  bodyweight?: number;
  experience?: TrainingExperience;
  records: readonly OneRepMaxRecord[];
}

export type LoadFeedback = "too_light" | "just_right" | "too_heavy";

/** The lifts every other lift is estimated from. */
export const KEY_LIFTS = [
  "back_squat",
  "deadlift",
  "bench_press",
  "strict_press",
] as const;
export type KeyLift = (typeof KEY_LIFTS)[number];

/**
 * Each strength lift's One Rep Max as a fraction of a key lift's. Dumbbell and
 * kettlebell ratios are per implement. Rough population averages: they only
 * have to beat one Rx weight for everyone, and logging corrects them.
 */
const KEY_LIFT_RATIOS: Record<string, { keyLift: KeyLift; ratio: number }> = {
  back_squat: { keyLift: "back_squat", ratio: 1 },
  front_squat: { keyLift: "back_squat", ratio: 0.85 },
  overhead_squat: { keyLift: "back_squat", ratio: 0.6 },
  thruster: { keyLift: "back_squat", ratio: 0.55 },
  goblet_squat: { keyLift: "back_squat", ratio: 0.3 },
  dumbbell_squat: { keyLift: "back_squat", ratio: 0.25 },
  dumbbell_thruster: { keyLift: "back_squat", ratio: 0.2 },
  kettlebell_thruster: { keyLift: "back_squat", ratio: 0.2 },
  dumbbell_walking_lunge: { keyLift: "back_squat", ratio: 0.2 },
  bulgarian_split_squat: { keyLift: "back_squat", ratio: 0.2 },
  dumbbell_step_up: { keyLift: "back_squat", ratio: 0.2 },

  deadlift: { keyLift: "deadlift", ratio: 1 },
  sumo_deadlift: { keyLift: "deadlift", ratio: 1 },
  hip_thrust: { keyLift: "deadlift", ratio: 1 },
  romanian_deadlift: { keyLift: "deadlift", ratio: 0.7 },
  clean: { keyLift: "deadlift", ratio: 0.6 },
  power_clean: { keyLift: "deadlift", ratio: 0.55 },
  hang_clean: { keyLift: "deadlift", ratio: 0.55 },
  clean_and_jerk: { keyLift: "deadlift", ratio: 0.55 },
  hang_power_clean: { keyLift: "deadlift", ratio: 0.5 },
  snatch: { keyLift: "deadlift", ratio: 0.45 },
  power_snatch: { keyLift: "deadlift", ratio: 0.4 },
  hang_snatch: { keyLift: "deadlift", ratio: 0.4 },
  kettlebell_deadlift: { keyLift: "deadlift", ratio: 0.35 },
  dumbbell_deadlift: { keyLift: "deadlift", ratio: 0.3 },
  dumbbell_clean: { keyLift: "deadlift", ratio: 0.2 },
  dumbbell_snatch: { keyLift: "deadlift", ratio: 0.2 },
  kettlebell_clean: { keyLift: "deadlift", ratio: 0.2 },
  kettlebell_snatch: { keyLift: "deadlift", ratio: 0.18 },

  bench_press: { keyLift: "bench_press", ratio: 1 },
  decline_bench_press: { keyLift: "bench_press", ratio: 1.05 },
  close_grip_bench_press: { keyLift: "bench_press", ratio: 0.9 },
  incline_barbell_bench_press: { keyLift: "bench_press", ratio: 0.85 },
  barbell_row: { keyLift: "bench_press", ratio: 0.75 },
  t_bar_row: { keyLift: "bench_press", ratio: 0.6 },
  dumbbell_row: { keyLift: "bench_press", ratio: 0.4 },
  dumbbell_bench_press: { keyLift: "bench_press", ratio: 0.37 },
  floor_press: { keyLift: "bench_press", ratio: 0.35 },
  meadows_row: { keyLift: "bench_press", ratio: 0.35 },
  incline_dumbbell_bench_press: { keyLift: "bench_press", ratio: 0.32 },
  chest_supported_dumbbell_row: { keyLift: "bench_press", ratio: 0.3 },
  dumbbell_guillotine_press: { keyLift: "bench_press", ratio: 0.3 },

  strict_press: { keyLift: "strict_press", ratio: 1 },
  push_press: { keyLift: "strict_press", ratio: 1.25 },
  push_jerk: { keyLift: "strict_press", ratio: 1.4 },
  dumbbell_press: { keyLift: "strict_press", ratio: 0.37 },
  turkish_get_up: { keyLift: "strict_press", ratio: 0.4 },
};

/**
 * Key-lift One Rep Max as a multiple of bodyweight, by experience. Conservative
 * versions of common strength standards: a first session should feel easy.
 */
const STANDARDS: Record<Sex, Record<TrainingExperience, Record<KeyLift, number>>> = {
  [Sex.Male]: {
    [TrainingExperience.New]: { back_squat: 0.75, deadlift: 1, bench_press: 0.6, strict_press: 0.4 },
    [TrainingExperience.Some]: { back_squat: 1.25, deadlift: 1.5, bench_press: 0.9, strict_press: 0.6 },
    [TrainingExperience.Experienced]: { back_squat: 1.75, deadlift: 2, bench_press: 1.25, strict_press: 0.8 },
  },
  [Sex.Female]: {
    [TrainingExperience.New]: { back_squat: 0.5, deadlift: 0.65, bench_press: 0.35, strict_press: 0.25 },
    [TrainingExperience.Some]: { back_squat: 0.85, deadlift: 1.1, bench_press: 0.55, strict_press: 0.4 },
    [TrainingExperience.Experienced]: { back_squat: 1.25, deadlift: 1.5, bench_press: 0.8, strict_press: 0.55 },
  },
};

/** Used with an experience level but no bodyweight. */
const TYPICAL_BODYWEIGHT: Record<Sex, number> = { [Sex.Male]: 185, [Sex.Female]: 150 };

/** Records older than this no longer describe the athlete (they may have detrained). */
const RECORD_LIFETIME_DAYS = 365;

/** Epley; undefined past 10 reps, where the estimate is too unreliable to load from. */
export function epleyOneRepMax(load: number, reps: number): number | undefined {
  if (!(load > 0) || !Number.isInteger(reps) || reps < 1 || reps > 10) {
    return undefined;
  }
  if (reps === 1) return Math.round(load);
  return Math.round(load * (1 + reps / 30));
}

/** The athlete's own latest value for this exact Movement, if still current. */
export function currentOneRepMax(
  records: readonly OneRepMaxRecord[],
  movementId: string,
  now: Date,
): number | undefined {
  const cutoff = now.getTime() - RECORD_LIFETIME_DAYS * 24 * 60 * 60 * 1000;
  const latest = records
    .filter(
      (record) =>
        record.movementId === movementId &&
        new Date(record.recordedAt).getTime() >= cutoff,
    )
    .sort(
      (left, right) =>
        new Date(right.recordedAt).getTime() - new Date(left.recordedAt).getTime(),
    )[0];
  return latest?.value;
}

export type OneRepMaxBasis = "record" | "key_lift" | "standards";

export interface OneRepMaxEstimate {
  value: number;
  basis: OneRepMaxBasis;
}

/**
 * Best available One Rep Max for a Movement: the athlete's own record, else a
 * key lift they recorded scaled by ratio, else strength standards from their
 * experience and bodyweight. Undefined means fall back to the Rx Pair.
 */
export function estimateOneRepMax(
  movementId: string,
  profile: StrengthProfile,
  now: Date,
): OneRepMaxEstimate | undefined {
  const own = currentOneRepMax(profile.records, movementId, now);
  if (own !== undefined) return { value: own, basis: "record" };

  const mapping = KEY_LIFT_RATIOS[movementId];
  if (!mapping) return undefined;

  const keyLiftMax = currentOneRepMax(profile.records, mapping.keyLift, now);
  if (keyLiftMax !== undefined) {
    return { value: Math.round(keyLiftMax * mapping.ratio), basis: "key_lift" };
  }

  if (profile.experience === undefined && profile.bodyweight === undefined) {
    return undefined;
  }
  const experience = profile.experience ?? TrainingExperience.New;
  const bodyweight = profile.bodyweight ?? TYPICAL_BODYWEIGHT[profile.sex];
  const keyLiftStandard =
    STANDARDS[profile.sex][experience][mapping.keyLift] * bodyweight;
  return {
    value: Math.round(keyLiftStandard * mapping.ratio),
    basis: "standards",
  };
}

/** True for lifts the key-lift table covers: the ones a percentage can resolve for. */
export function hasOneRepMaxModel(movementId: string): boolean {
  return movementId in KEY_LIFT_RATIOS;
}

/**
 * The lift itself, plus every lift estimated from it when it is a key lift. Empty for
 * lifts outside the key-lift table.
 */
export function liftsEstimatedFrom(movementId: string): string[] {
  if (!hasOneRepMaxModel(movementId)) return [];
  const dependents = Object.keys(KEY_LIFT_RATIOS).filter(
    (id) => id !== movementId && KEY_LIFT_RATIOS[id].keyLift === movementId,
  );
  return [movementId, ...dependents];
}

/** Only sets the proportion between two lifts, so any one athlete will do. */
const REFERENCE_PROFILE: StrengthProfile = {
  sex: Sex.Male,
  experience: TrainingExperience.Some,
  records: [],
};

/**
 * The load on one lift that is as hard as `load` on another, unrounded.
 * Undefined unless the key-lift table covers both.
 */
export function equivalentLoad(
  load: number,
  fromMovementId: string,
  toMovementId: string,
): number | undefined {
  const now = new Date();
  const from = estimateOneRepMax(fromMovementId, REFERENCE_PROFILE, now);
  const to = estimateOneRepMax(toMovementId, REFERENCE_PROFILE, now);
  return from && to ? (load * to.value) / from.value : undefined;
}

/** A percentage of a One Rep Max, rounded down to a loadable 5 lb step. */
export function loadAtPercent(
  oneRepMax: number,
  percent: number,
  movement: Pick<Movement, "equipment">,
): number {
  const raw = (oneRepMax * percent) / 100;
  const floor = movement.equipment.includes(Equipment.Barbell) ? 45 : 5;
  return Math.max(floor, Math.floor(raw / 5) * 5);
}

const FEEDBACK_FACTOR: Record<LoadFeedback, number> = {
  too_light: 1.05,
  just_right: 1,
  too_heavy: 0.92,
};

/** The new One Rep Max after "too light / too heavy"; undefined when nothing changes. */
export function applyLoadFeedback(
  current: number,
  feedback: LoadFeedback,
): number | undefined {
  if (feedback === "just_right") return undefined;
  return Math.round(current * FEEDBACK_FACTOR[feedback]);
}

/**
 * New `logged` records from a result: one per Movement whose Epley estimate
 * beats the current estimate, whatever its basis. Logged sets only ever raise
 * an estimate: most aren't max efforts, and the log form prefills the
 * prescribed load, so an untouched 75% set would otherwise ratchet loads down.
 * "Too heavy" feedback is how an estimate comes down.
 */
export function recordsFromResult(
  result: Pick<WorkoutResult, "movementResults" | "performedAt">,
  profile: StrengthProfile,
  now: Date,
): OneRepMaxRecord[] {
  const best = new Map<string, number>();
  for (const movementResult of result.movementResults) {
    if (!hasOneRepMaxModel(movementResult.movementId)) continue;
    if (movementResult.load === undefined || movementResult.reps === undefined) {
      continue;
    }
    const estimate = epleyOneRepMax(movementResult.load, movementResult.reps);
    if (estimate === undefined) continue;
    best.set(
      movementResult.movementId,
      Math.max(estimate, best.get(movementResult.movementId) ?? 0),
    );
  }

  return [...best].flatMap(([movementId, value]) => {
    const current = estimateOneRepMax(movementId, profile, now);
    if (current !== undefined && current.value >= value) return [];
    return [{ movementId, value, source: "logged" as const, recordedAt: result.performedAt }];
  });
}
