import { ScoreType } from "../models/workout";
import type { WorkoutResult } from "../models/workout-result";

export const DEFAULT_ZONE_2_TARGET = 150;

/** Without a target zone, this RPE or lower says it was easy. */
const EASY_RPE = 4;
/** At this RPE or higher it wasn't easy, whatever zone was planned. */
const HARD_RPE = 7;

type CardioResult = Pick<WorkoutResult, "scoreType" | "rpe" | "movementResults">;

/** Cardio gentle enough to recover from overnight, so it adds minutes but not Fatigue. */
export function isEasyCardio(result: CardioResult): boolean {
  if (result.scoreType !== ScoreType.Cardio) return false;
  const zone = result.movementResults[0]?.heartRateZone;
  if (zone === undefined) return result.rpe !== undefined && result.rpe <= EASY_RPE;
  return zone <= 2 && (result.rpe ?? 0) < HARD_RPE;
}

/** Minutes of Zone 2 logged over the last `days` days. */
export function zone2Minutes(results: WorkoutResult[], days = 7, now = new Date()): number {
  const end = now.getTime();
  const start = end - days * 86_400_000;
  const seconds = results
    .filter((result) => {
      const at = new Date(result.performedAt).getTime();
      return (
        at > start &&
        at <= end &&
        isEasyCardio(result) &&
        result.movementResults[0]?.heartRateZone === 2
      );
    })
    .reduce((sum, { timeSeconds }) => sum + (timeSeconds ?? 0), 0);
  return Math.round(seconds / 60);
}
