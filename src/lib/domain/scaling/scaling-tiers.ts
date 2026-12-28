import type { Movement } from "../models/movement";
import { WorkoutFormat, type Workout, type MovementPrescription } from "../models/workout";
import type { MovementConstraint } from "../models/impediment";
import { DifficultyTier } from "../models/movement";
import { getMovement, getAllMovements } from "../movements/library";
import type { EquipmentInventory } from "../models/equipment";
import { checkMovement } from "./constraint-engine";
import { equivalentLoad } from "../strength/one-rep-max";
import { isBodyweightStrength, isLoadedStrength } from "../strength/strength-movements";

/**
 * Ordered difficulty tiers from easiest to hardest.
 */
const TIER_ORDER: DifficultyTier[] = [
  DifficultyTier.Beginner,
  DifficultyTier.Intermediate,
  DifficultyTier.Advanced,
  DifficultyTier.Rx,
  DifficultyTier.RxPlus,
];

function tierIndex(tier: DifficultyTier): number {
  return TIER_ORDER.indexOf(tier);
}

/**
 * Load scaling factors per tier, relative to Rx loads.
 */
const TIER_LOAD_SCALE: Record<DifficultyTier, number> = {
  [DifficultyTier.Beginner]: 0.45,
  [DifficultyTier.Intermediate]: 0.65,
  [DifficultyTier.Advanced]: 0.85,
  [DifficultyTier.Rx]: 1.0,
  [DifficultyTier.RxPlus]: 1.1,
};

/**
 * Rep scaling factors per tier, relative to Rx reps.
 * Beginners get fewer reps to maintain quality; Rx+ gets more.
 */
const TIER_REP_SCALE: Record<DifficultyTier, number> = {
  [DifficultyTier.Beginner]: 0.6,
  [DifficultyTier.Intermediate]: 0.8,
  [DifficultyTier.Advanced]: 1.0,
  [DifficultyTier.Rx]: 1.0,
  [DifficultyTier.RxPlus]: 1.2,
};

/**
 * A scaled version of a workout at a specific difficulty tier.
 */
export interface ScaledWorkout {
  /** The difficulty tier this version targets */
  tier: DifficultyTier;
  /** The workout with scaled movements, loads, and reps */
  workout: Workout;
  /** Per-movement scaling notes explaining what changed */
  scalingNotes: ScalingNote[];
}

export interface ScalingNote {
  /** Original movement ID */
  originalId: string;
  /** Original movement name */
  originalName: string;
  /** What happened: "kept", "substituted", "scaled_load", "scaled_reps" */
  changes: string[];
  /** The movement used in this tier */
  tieredMovementId: string;
  tieredMovementName: string;
}

/** What an athlete's easier movements must still respect. */
export interface TierLimits {
  equipment: EquipmentInventory;
  constraints?: MovementConstraint | null;
  optedOut?: ReadonlySet<string>;
}

/** Strength swaps like for like: a loaded lift never becomes bodyweight or cardio. */
function isStrengthSwap(original: Movement, candidate: Movement): boolean {
  if (original.loadType !== "weighted") return isBodyweightStrength(candidate);
  return (
    isLoadedStrength(candidate) &&
    equivalentLoad(1, original.id, candidate.id) !== undefined
  );
}

/**
 * Find a substitute for a movement at a target difficulty tier.
 *
 * Walks the substitution chain and searches the library for a movement
 * that trains at least one of the same Muscles at or below the target tier.
 */
function findTieredMovement(
  movement: Movement,
  targetTier: DifficultyTier,
  limits: TierLimits,
  canSwapTo: (candidate: Movement) => boolean,
): Movement {
  const targetIdx = tierIndex(targetTier);
  const movementIdx = tierIndex(movement.difficulty);

  // If the movement is already at or below the target tier, keep it
  if (movementIdx <= targetIdx) return movement;

  const isAllowed = (candidate: Movement) =>
    canSwapTo(candidate) &&
    checkMovement(
      candidate,
      limits.constraints ?? null,
      limits.equipment,
      limits.optedOut,
    ).allowed;

  // Check substitution chain for something at or below the target tier
  for (const subId of movement.substitutions) {
    const candidate = getMovement(subId);
    if (!candidate || !isAllowed(candidate)) continue;

    if (tierIndex(candidate.difficulty) <= targetIdx) {
      return candidate;
    }
  }

  // Broader search: shared Muscle, at or below target tier
  const originalMuscles = new Set([
    ...movement.primaryMuscles,
    ...movement.secondaryMuscles,
  ]);
  const candidates: Array<{ m: Movement; score: number }> = [];

  for (const candidate of getAllMovements()) {
    if (candidate.id === movement.id) continue;
    if (candidate.tags.includes("steady_cardio")) continue;

    if (!isAllowed(candidate)) continue;

    if (tierIndex(candidate.difficulty) > targetIdx) continue;

    const sharedMuscles = [
      ...candidate.primaryMuscles,
      ...candidate.secondaryMuscles,
    ].filter((muscle) =>
      originalMuscles.has(muscle)
    ).length;
    if (sharedMuscles === 0) continue;

    const sameModality = candidate.modality === movement.modality ? 1 : 0;
    const score = sharedMuscles * 10 + sameModality;
    candidates.push({ m: candidate, score });
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0].m;
  }

  // No substitute found, keep original
  return movement;
}

/**
 * Scale a single movement prescription to a target tier.
 */
function scalePrescription(
  prescription: MovementPrescription,
  targetTier: DifficultyTier,
  limits: TierLimits,
  canSwapTo: (original: Movement, candidate: Movement) => boolean,
  isStrength: boolean,
): { prescription: MovementPrescription; note: ScalingNote } {
  const original = prescription.movement ?? getMovement(prescription.movementId);
  if (!original) {
    return {
      prescription: { ...prescription },
      note: {
        originalId: prescription.movementId,
        originalName: prescription.movementId,
        changes: [],
        tieredMovementId: prescription.movementId,
        tieredMovementName: prescription.movementId,
      },
    };
  }

  const tiered = findTieredMovement(original, targetTier, limits, (candidate) =>
    canSwapTo(original, candidate),
  );
  const changes: string[] = [];

  const scaled: MovementPrescription = {
    movementId: tiered.id,
    movement: tiered,
  };

  if (tiered.id !== original.id) {
    changes.push(`substituted: ${original.name} → ${tiered.name}`);
  } else {
    changes.push("kept");
  }

  // Scale load
  const loadScale = TIER_LOAD_SCALE[targetTier];
  if (prescription.load !== undefined) {
    // Strength swaps between lifts of very different capacity (deadlift to dumbbells).
    const load =
      (isStrength && equivalentLoad(prescription.load, original.id, tiered.id)) ||
      prescription.load;
    scaled.load = Math.round(load * loadScale);
    if (loadScale !== 1.0) {
      changes.push(`load: ${prescription.load}lbs → ${scaled.load}lbs`);
    }
  }

  // Scale reps
  const repScale = TIER_REP_SCALE[targetTier];
  if (prescription.reps !== undefined && prescription.reps > 0) {
    scaled.reps = Math.max(1, Math.round(prescription.reps * repScale));
    if (repScale !== 1.0) {
      changes.push(`reps: ${prescription.reps} → ${scaled.reps}`);
    }
  } else if (prescription.reps !== undefined) {
    scaled.reps = prescription.reps;
  }

  // Pass through distance, duration, calories unchanged
  if (prescription.distance !== undefined) scaled.distance = prescription.distance;
  if (prescription.duration !== undefined) scaled.duration = prescription.duration;
  if (prescription.calories !== undefined) scaled.calories = prescription.calories;
  if (prescription.heartRateZone !== undefined) scaled.heartRateZone = prescription.heartRateZone;
  if (prescription.notes !== undefined) scaled.notes = prescription.notes;

  return {
    prescription: scaled,
    note: {
      originalId: original.id,
      originalName: original.name,
      changes,
      tieredMovementId: tiered.id,
      tieredMovementName: tiered.name,
    },
  };
}

/**
 * Generate a scaled version of a workout at a specific difficulty tier.
 */
export function scaleWorkoutToTier(
  workout: Workout,
  targetTier: DifficultyTier,
  limits: TierLimits,
): ScaledWorkout {
  const scalingNotes: ScalingNote[] = [];
  const scaledMovements: MovementPrescription[] = [];

  const isStrength = workout.format === WorkoutFormat.Strength;
  const usedIds = new Set(workout.movements.map(({ movementId }) => movementId));
  const canSwapTo = (original: Movement, candidate: Movement) =>
    !isStrength ||
    (!usedIds.has(candidate.id) && isStrengthSwap(original, candidate));

  for (const p of workout.movements) {
    const { prescription, note } = scalePrescription(
      p,
      targetTier,
      limits,
      canSwapTo,
      isStrength,
    );
    usedIds.add(prescription.movementId);
    scaledMovements.push(prescription);
    scalingNotes.push(note);
  }

  const scaledWorkout: Workout = {
    ...workout,
    id: `${workout.id}_${targetTier}`,
    name: `${workout.name} (${tierLabel(targetTier)})`,
    movements: scaledMovements,
    isBenchmark: false,
  };

  return {
    tier: targetTier,
    workout: scaledWorkout,
    scalingNotes,
  };
}

/**
 * Generate all scaling tiers for a workout.
 * Returns an array of scaled workouts from Beginner through Rx+.
 */
export function generateAllScalingTiers(
  workout: Workout,
  limits: TierLimits,
): ScaledWorkout[] {
  return TIER_ORDER.map((tier) =>
    scaleWorkoutToTier(workout, tier, limits)
  );
}

function tierLabel(tier: DifficultyTier): string {
  switch (tier) {
    case DifficultyTier.Beginner:
      return "Beginner";
    case DifficultyTier.Intermediate:
      return "Intermediate";
    case DifficultyTier.Advanced:
      return "Advanced";
    case DifficultyTier.Rx:
      return "Rx";
    case DifficultyTier.RxPlus:
      return "Rx+";
  }
}
