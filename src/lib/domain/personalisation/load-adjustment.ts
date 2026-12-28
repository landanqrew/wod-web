import type { MovementPrescription } from "../models/workout";
import type { WorkoutResult } from "../models/workout-result";
import { heaviestPerMovement } from "../tracking/movement-results";
import { groupBySession } from "../tracking/sessions";

export const DEFAULT_LOAD_ADJUSTMENT_REVIEW_SESSIONS = 5;

export interface MovementLoadAdjustment {
  movementId: string;
  ratio: number;
}

export function deriveLoadAdjustmentRatio(
  overrideLoad: number,
  libraryRxLoad: number,
): number {
  if (!(overrideLoad > 0) || !(libraryRxLoad > 0)) {
    throw new Error("Load Adjustment loads must be positive");
  }
  const ratio = overrideLoad / libraryRxLoad;
  if (ratio > 1) {
    throw new Error("Load Adjustments cannot increase load");
  }
  return Math.round(ratio * 10_000) / 10_000;
}

export function applyLoadAdjustment(
  prescription: MovementPrescription,
  adjustment: MovementLoadAdjustment,
): MovementPrescription {
  if (!(adjustment.ratio > 0) || adjustment.ratio > 1) {
    throw new Error("Load Adjustments cannot increase load");
  }
  if (
    prescription.movementId !== adjustment.movementId ||
    prescription.load === undefined
  ) {
    return { ...prescription };
  }
  return {
    ...prescription,
    load: Math.round(prescription.load * adjustment.ratio),
  };
}

export function loadAdjustmentReview(
  results: readonly WorkoutResult[],
  policy: {
    movementId: string;
    referenceLoad: number;
    createdAt: string;
    requiredCleanSessions: number;
  },
): { cleanSessionRun: number; reviewDue: boolean } {
  if (policy.requiredCleanSessions < 1) {
    throw new Error("Review run must include at least one session");
  }
  const sinceCreated = [...results]
    .filter(
      ({ performedAt }) =>
        new Date(performedAt).getTime() >= new Date(policy.createdAt).getTime(),
    )
    .sort(
      (left, right) =>
        new Date(right.performedAt).getTime() -
        new Date(left.performedAt).getTime(),
    );
  const sessions = groupBySession(sinceCreated)
    .map((session) =>
      session.flatMap((result) =>
        heaviestPerMovement(result).filter(
          ({ movementId }) => movementId === policy.movementId,
        ),
      ),
    )
    .filter((session) => session.length > 0);

  let cleanSessionRun = 0;
  for (const session of sessions) {
    const isClean = session.every(
      ({ rx, load }) => rx && load !== undefined && load >= policy.referenceLoad,
    );
    if (!isClean) break;
    cleanSessionRun += 1;
  }
  return {
    cleanSessionRun,
    reviewDue: cleanSessionRun >= policy.requiredCleanSessions,
  };
}
