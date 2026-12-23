import type { Movement } from "../models/movement";
import type {
  Impediment,
  MovementConstraint,
  ScopedLoadCap,
} from "../models/impediment";
import { ImpedimentCategory } from "../models/impediment";
import type { EquipmentInventory } from "../models/equipment";
import { Equipment } from "../models/equipment";

/**
 * Result of checking whether a movement is allowed for an athlete.
 */
export interface MovementCheck {
  /** Is the movement allowed? */
  allowed: boolean;
  /** Reasons it was rejected (empty if allowed) */
  reasons: string[];
  /** If load is capped, the max percentage (undefined = no cap) */
  maxLoadPercent?: number;
  /** Suggestions for the athlete/coach */
  warnings: string[];
}

/** Pregnancy and postpartum limit whole-body load, whatever area is recorded. */
const WHOLE_BODY_CATEGORIES = new Set<ImpedimentCategory>([
  ImpedimentCategory.Pregnancy,
  ImpedimentCategory.Postpartum,
]);

/**
 * An injury-type impediment caps only movements involving its affected area;
 * pregnancy, postpartum, and impediments with no recorded area cap everything.
 * Derived here rather than stored, so existing impediments pick it up as-is.
 */
function loadCapScope(impediment: Impediment): ScopedLoadCap | null {
  const cap = impediment.constraints.maxLoadPercent;
  if (cap === undefined || WHOLE_BODY_CATEGORIES.has(impediment.category)) {
    return null;
  }
  if (
    impediment.affectedMuscles.length === 0 &&
    impediment.affectedJoints.length === 0
  ) {
    return null;
  }
  return {
    maxLoadPercent: cap,
    muscles: impediment.affectedMuscles,
    joints: impediment.affectedJoints,
  };
}

/**
 * Merge multiple impediment constraints into a single combined constraint.
 * Uses the most restrictive value for each field. Load caps from injury-type
 * impediments are kept per affected area in `scopedLoadCaps`; only whole-body
 * caps go into `maxLoadPercent`.
 */
export function mergeConstraints(
  impediments: Impediment[]
): MovementConstraint | null {
  if (impediments.length === 0) return null;

  const allConstraints = impediments.map((i) => i.constraints);
  const scopedLoadCaps: ScopedLoadCap[] = [];
  const wholeBodyCaps: MovementConstraint[] = [];
  for (const impediment of impediments) {
    const scoped = loadCapScope(impediment);
    if (scoped) scopedLoadCaps.push(scoped);
    else wholeBodyCaps.push(impediment.constraints);
  }

  const merged: MovementConstraint = {
    avoidMuscles: [
      ...new Set(allConstraints.flatMap((constraint) => constraint.avoidMuscles)),
    ],
    avoidJoints: [
      ...new Set(allConstraints.flatMap((constraint) => constraint.avoidJoints)),
    ],
    avoidTags: [...new Set(allConstraints.flatMap((c) => c.avoidTags))],
    // For booleans: if ANY constraint disallows, it's disallowed
    allowHighImpact: allConstraints.every((c) => c.allowHighImpact),
    allowOverhead: allConstraints.every((c) => c.allowOverhead),
    allowInversion: allConstraints.every((c) => c.allowInversion),
    allowProne: allConstraints.every((c) => c.allowProne),
    allowKipping: allConstraints.every((c) => c.allowKipping),
    allowHeavyAxialLoad: allConstraints.every((c) => c.allowHeavyAxialLoad),
    // For load percent: the lowest whole-body cap; area caps apply per movement
    maxLoadPercent: getMinLoadPercent(wholeBodyCaps),
    scopedLoadCaps,
  };

  return merged;
}

function getMinLoadPercent(constraints: MovementConstraint[]): number | undefined {
  const caps = constraints
    .map((c) => c.maxLoadPercent)
    .filter((v): v is number => v !== undefined);
  if (caps.length === 0) return undefined;
  return Math.min(...caps);
}

/** Shown on the Roster; deliberately says no more than that the athlete opted out. */
export const OPTED_OUT_REASON = "Opted out";

/**
 * Check whether a specific movement is allowed given combined constraints
 * and available equipment.
 */
export function checkMovement(
  movement: Movement,
  constraints: MovementConstraint | null,
  equipment: EquipmentInventory,
  optedOut?: ReadonlySet<string>,
): MovementCheck {
  const reasons: string[] = [];
  const warnings: string[] = [];

  // ── Movement Opt-Out ─────────────────────────────────────────────
  if (optedOut?.has(movement.id)) reasons.push(OPTED_OUT_REASON);

  // ── Equipment check ──────────────────────────────────────────────
  for (const req of movement.equipment) {
    if (req !== Equipment.None && !equipment.has(req)) {
      reasons.push(`Missing equipment: ${req}`);
    }
  }

  // If no constraints, only equipment matters
  if (!constraints) {
    return {
      allowed: reasons.length === 0,
      reasons,
      warnings,
    };
  }

  // ── Muscle check ─────────────────────────────────────────────────
  const trainedMuscles = [
    ...movement.primaryMuscles,
    ...movement.secondaryMuscles,
  ];
  const hitMuscles = trainedMuscles.filter((muscle) =>
    constraints.avoidMuscles.includes(muscle)
  );
  if (hitMuscles.length > 0) {
    const primaryHits = movement.primaryMuscles.filter((muscle) =>
      constraints.avoidMuscles.includes(muscle)
    );
    const secondaryHits = movement.secondaryMuscles.filter((muscle) =>
      constraints.avoidMuscles.includes(muscle)
    );

    if (primaryHits.length > 0) {
      reasons.push(`Trains protected Muscle(s): ${primaryHits.join(", ")}`);
    }
    if (secondaryHits.length > 0) {
      warnings.push(
        `Secondarily trains protected Muscle(s): ${secondaryHits.join(", ")} -- use with caution`
      );
    }
  }

  // ── Joint check ──────────────────────────────────────────────────
  const loadedJointHits = movement.loadedJoints.filter((joint) =>
    constraints.avoidJoints.includes(joint)
  );
  if (loadedJointHits.length > 0) {
    reasons.push(`Loads protected joint(s): ${loadedJointHits.join(", ")}`);
  }

  // ── Tag-based checks ─────────────────────────────────────────────
  const movementTags = new Set<string>(movement.tags);

  for (const avoidTag of constraints.avoidTags) {
    if (movementTags.has(avoidTag)) {
      reasons.push(`Tagged as "${avoidTag}" which is restricted`);
    }
  }

  // ── Specific movement property checks ────────────────────────────
  if (!constraints.allowHighImpact && movementTags.has("high_impact")) {
    reasons.push("High-impact movements restricted");
  }

  if (!constraints.allowOverhead && movementTags.has("overhead")) {
    reasons.push("Overhead movements restricted");
  }

  if (!constraints.allowInversion && movementTags.has("inverted")) {
    reasons.push("Inverted positions restricted");
  }

  if (!constraints.allowProne && movementTags.has("prone")) {
    reasons.push("Prone positions restricted");
  }

  if (!constraints.allowKipping && movementTags.has("kipping")) {
    reasons.push("Kipping movements restricted");
  }

  if (!constraints.allowHeavyAxialLoad && movementTags.has("axial_load")) {
    reasons.push("Heavy axial loading restricted");
  }

  // ── Load cap ─────────────────────────────────────────────────────
  const maxLoadPercent = applicableLoadCap(movement, constraints);
  if (maxLoadPercent !== undefined) {
    if (maxLoadPercent === 0 && movement.loadType === "weighted") {
      reasons.push("All weighted loading restricted");
    } else if (maxLoadPercent > 0 && movement.loadType === "weighted") {
      warnings.push(`Load capped at ${maxLoadPercent}% of normal`);
    }
  }

  return {
    allowed: reasons.length === 0,
    reasons,
    maxLoadPercent,
    warnings,
  };
}

/** True when the movement trains one of the Muscles or loads one of the joints. */
function involvesArea(movement: Movement, cap: ScopedLoadCap): boolean {
  return (
    [...movement.primaryMuscles, ...movement.secondaryMuscles].some((muscle) =>
      cap.muscles.includes(muscle),
    ) || movement.loadedJoints.some((joint) => cap.joints.includes(joint))
  );
}

/** The lowest of the whole-body cap and any area caps this movement falls under. */
function applicableLoadCap(
  movement: Movement,
  constraints: MovementConstraint,
): number | undefined {
  const caps = [
    constraints.maxLoadPercent,
    ...(constraints.scopedLoadCaps ?? [])
      .filter((cap) => involvesArea(movement, cap))
      .map((cap) => cap.maxLoadPercent),
  ].filter((cap): cap is number => cap !== undefined);
  return caps.length === 0 ? undefined : Math.min(...caps);
}

/**
 * Filter a list of movements to only those allowed by constraints + equipment.
 */
export function filterAllowedMovements(
  movements: Movement[],
  constraints: MovementConstraint | null,
  equipment: EquipmentInventory,
  optedOut?: ReadonlySet<string>,
): Movement[] {
  return movements.filter(
    (m) => checkMovement(m, constraints, equipment, optedOut).allowed
  );
}
