import { Sex, type Athlete } from "../models/athlete";
import {
  WorkoutFormat,
  type MovementPrescription,
  type Workout,
} from "../models/workout";
import { isCardioMovement } from "../cardio/cardio";
import { getMovement } from "../movements/library";
import { mergeConstraints } from "../scaling/constraint-engine";
import { findSubstitution } from "../scaling/substitution";
import { createMovementPrescription } from "../prescription";
import { keepTimedEffort } from "../intervals";
import type { Movement } from "../models/movement";
import {
  estimateOneRepMax,
  loadAtPercent,
  type OneRepMaxBasis,
  type StrengthProfile,
} from "../strength/one-rep-max";

export type PersonalisationContext = Pick<
  Athlete,
  "sex" | "equipment" | "impediments" | "optedOutMovements"
> & {
  /** One Rep Max data; without it percentage loads fall back to the Rx Pair. */
  strength?: StrengthProfile;
  now?: Date;
};

const BASIS_LABEL: Record<OneRepMaxBasis, string> = {
  record: "your One Rep Max",
  key_lift: "a One Rep Max estimated from your key lifts",
  standards: "a One Rep Max estimated from your experience and bodyweight",
};

/**
 * Resolve "@ N%" against the athlete's One Rep Max. A load cap becomes a ceiling
 * of that share of the One Rep Max (ADR-0010). Undefined: keep the Rx fallback.
 */
function resolvePercentLoad(
  percentOfMax: number | undefined,
  movement: Movement,
  loadScale: number,
  context: PersonalisationContext,
): { load: number; explanation: string } | undefined {
  if (percentOfMax === undefined || !context.strength) return undefined;
  if (movement.loadType !== "weighted") return undefined;
  const estimate = estimateOneRepMax(
    movement.id,
    context.strength,
    context.now ?? new Date(),
  );
  if (!estimate) return undefined;
  const target = loadAtPercent(estimate.value, percentOfMax, movement);
  const load =
    loadScale < 1
      ? Math.min(target, loadAtPercent(estimate.value, loadScale * 100, movement))
      : target;
  return {
    load,
    explanation: `${percentOfMax}% of ${BASIS_LABEL[estimate.basis]} (${estimate.value} lb)`,
  };
}

export interface PersonalisationChange {
  movementIndex: number;
  originalMovementId: string;
  personalisedMovementId: string;
  explanations: string[];
}

export interface PersonalisationResult {
  workout: Workout;
  changes: PersonalisationChange[];
}

export interface UnresolvedPersonalisation {
  movementIndex: number;
  movementId: string;
  explanations: string[];
}

/** Raised instead of returning a Workout that is known to be unsafe. */
export class UnableToPersonaliseWorkoutError extends Error {
  constructor(public readonly unresolved: UnresolvedPersonalisation[]) {
    super("Unable to find a safe substitute for every movement");
    this.name = "UnableToPersonaliseWorkoutError";
  }
}

/** Apply one Athlete's constraints and equipment to an existing Workout. */
export function personaliseWorkout(
  workout: Workout,
  context: PersonalisationContext,
): PersonalisationResult {
  const constraints = mergeConstraints(context.impediments);
  const changes: PersonalisationChange[] = [];
  const unresolved: UnresolvedPersonalisation[] = [];

  const movements = workout.movements.map((prescription, movementIndex) => {
    const resolvedRxPair = prescription.rxLoad !== undefined;
    const { rxLoad, ...prescriptionWithoutRxPair } = prescription;
    const athletePrescription: MovementPrescription = rxLoad !== undefined
      ? {
          ...prescriptionWithoutRxPair,
          load:
            context.sex === Sex.Male ? rxLoad.male : rxLoad.female,
        }
      : { ...prescription };
    const movement =
      prescription.movement ?? getMovement(prescription.movementId);
    if (!movement) {
      unresolved.push({
        movementIndex,
        movementId: prescription.movementId,
        explanations: [
          `Movement "${prescription.movementId}" was not found in the library`,
        ],
      });
      return { ...prescription };
    }

    const result = findSubstitution(
      movement,
      constraints,
      context.equipment,
      context.optedOutMovements,
      workout.format === WorkoutFormat.Cardio ? isCardioMovement : undefined,
    );
    if (!result.replacement) {
      unresolved.push({
        movementIndex,
        movementId: prescription.movementId,
        explanations: result.originalReasons,
      });
      return { ...prescription };
    }

    const substituted = result.replacement.id !== prescription.movementId;
    const scalesExistingLoad =
      athletePrescription.load !== undefined && result.loadScale !== 1;
    if (
      !substituted &&
      !scalesExistingLoad &&
      !resolvedRxPair &&
      prescription.percentOfMax === undefined
    ) {
      return { ...prescription };
    }

    const personalised: MovementPrescription = substituted
      ? {
          ...keepTimedEffort(
            workout,
            prescription,
            createMovementPrescription(
              result.replacement,
              workout.format,
              context.sex,
            ),
          ),
          ...(prescription.notes !== undefined
            ? { notes: prescription.notes }
            : {}),
        }
      : { ...athletePrescription };

    if (substituted && workout.format === WorkoutFormat.Cardio) {
      personalised.duration = prescription.duration;
      personalised.heartRateZone = prescription.heartRateZone;
    } else if (substituted) {
      const originalUsesReps =
        movement.loadType === "bodyweight" || movement.loadType === "weighted";
      const replacementUsesReps =
        result.replacement.loadType === "bodyweight" ||
        result.replacement.loadType === "weighted";
      if (
        originalUsesReps &&
        replacementUsesReps &&
        prescription.reps !== undefined
      ) {
        personalised.reps = prescription.reps;
      }
      if (
        movement.loadType === result.replacement.loadType &&
        movement.loadType === "distance" &&
        prescription.distance !== undefined
      ) {
        personalised.distance = prescription.distance;
      }
      if (
        movement.loadType === result.replacement.loadType &&
        movement.loadType === "calories" &&
        prescription.calories !== undefined
      ) {
        personalised.calories = prescription.calories;
      }
      if (
        movement.loadType === result.replacement.loadType &&
        movement.loadType === "duration" &&
        prescription.duration !== undefined
      ) {
        personalised.duration = prescription.duration;
      }
      if (personalised.load !== undefined && result.loadScale !== 1) {
        personalised.load = Math.round(personalised.load * result.loadScale);
      }
    } else if (
      athletePrescription.load !== undefined &&
      result.loadScale !== 1
    ) {
      personalised.load = Math.round(
        athletePrescription.load * result.loadScale,
      );
    }

    const percentLoad = resolvePercentLoad(
      prescription.percentOfMax,
      result.replacement,
      result.loadScale,
      context,
    );
    if (percentLoad) {
      personalised.load = percentLoad.load;
      personalised.percentOfMax = prescription.percentOfMax;
    } else {
      // Unresolved: the athlete gets the Rx fallback, so don't label it "@ N%".
      delete personalised.percentOfMax;
    }

    if (
      substituted ||
      resolvedRxPair ||
      personalised.load !== prescription.load
    ) {
      changes.push({
        movementIndex,
        originalMovementId: prescription.movementId,
        personalisedMovementId: result.replacement.id,
        explanations: [
          ...(percentLoad
            ? [percentLoad.explanation]
            : resolvedRxPair && !substituted
              ? [`Resolved Rx Pair for ${context.sex} Athlete`]
              : []),
          ...result.originalReasons,
          ...result.replacementWarnings,
        ],
      });
    }

    return personalised;
  });

  if (unresolved.length > 0) {
    throw new UnableToPersonaliseWorkoutError(unresolved);
  }

  return {
    workout: { ...workout, movements },
    changes,
  };
}
