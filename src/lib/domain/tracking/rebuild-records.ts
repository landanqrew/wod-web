import type { PersonalRecord, WorkoutResult } from "../models/workout-result";
import {
  applyLoadFeedback,
  epleyOneRepMax,
  estimateOneRepMax,
  recordsFromResult,
  type LoadFeedback,
  type OneRepMaxRecord,
  type OneRepMaxSource,
  type StrengthProfile,
} from "../strength/one-rep-max";
import { heaviestPerMovement } from "./movement-results";
import { PRTracker } from "./pr-tracker";

/** A One Rep Max record that came from a logged result, so it changes with it. */
export type DerivedOneRepMax = OneRepMaxRecord & { workoutResultId: string };

/**
 * Work out which results were PRs when they were performed.
 *
 * `results` must be oldest first. `fixed` records have no result behind them, so
 * they stay as they are and only set the bar for what comes after.
 */
export function rebuildPersonalRecords(
  results: readonly WorkoutResult[],
  fixed: readonly PersonalRecord[],
  isWanted: (record: PersonalRecord) => boolean,
): PersonalRecord[] {
  const standing: PersonalRecord[] = [];
  const tracker = new PRTracker(standing);
  const waiting = [...fixed].sort((a, b) => timeOf(a.achievedAt) - timeOf(b.achievedAt));

  return results.flatMap((result) => {
    while (waiting[0] && timeOf(waiting[0].achievedAt) <= timeOf(result.performedAt)) {
      standing.push(waiting.shift()!);
    }
    const earned = tracker.detectPRs(result).filter(isWanted);
    standing.push(...earned);
    return earned;
  });
}

/**
 * Replay what results taught us about loads, for the given Movements only: Epley
 * estimates from the sets, then the athlete's "too light / too heavy" on top.
 *
 * `results` must be oldest first. `fixed` records are kept by the caller and take
 * their place in the timeline by date.
 */
export function rebuildOneRepMaxes({
  results,
  fixed,
  athlete,
  movementIds,
  storedValue,
}: {
  results: readonly WorkoutResult[];
  fixed: readonly OneRepMaxRecord[];
  athlete: Omit<StrengthProfile, "records">;
  movementIds: ReadonlySet<string>;
  /**
   * What a result that hasn't changed gave last time. Strength standards move with
   * bodyweight and experience, so today's must not judge or redo it.
   */
  storedValue: (resultId: string, movementId: string, source: OneRepMaxSource) => number | undefined;
}): DerivedOneRepMax[] {
  const standing: OneRepMaxRecord[] = [];
  const derived: DerivedOneRepMax[] = [];
  const latest = new Map<string, number>();
  const waiting = [...fixed].sort((a, b) => timeOf(a.recordedAt) - timeOf(b.recordedAt));

  function stand(record: OneRepMaxRecord) {
    standing.push(record);
    latest.set(record.movementId, timeOf(record.recordedAt));
  }

  /** The newest record wins, so one that follows another must be strictly later. */
  function derive(result: WorkoutResult, record: Omit<OneRepMaxRecord, "recordedAt">) {
    const previous = latest.get(record.movementId) ?? -Infinity;
    const recordedAt = new Date(Math.max(timeOf(result.performedAt), previous + 1)).toISOString();
    stand({ ...record, recordedAt });
    derived.push({ ...record, recordedAt, workoutResultId: result.id });
  }

  for (const result of results) {
    const performedAt = new Date(result.performedAt);
    while (waiting[0] && timeOf(waiting[0].recordedAt) <= performedAt.getTime()) {
      stand(waiting.shift()!);
    }

    // Movements in one session are judged against what was known before it, not each other.
    const before = [...standing];
    const heaviest = heaviestPerMovement(result).filter(({ movementId }) => movementIds.has(movementId));
    for (const { movementId } of heaviest) {
      const profile: StrengthProfile =
        storedValue(result.id, movementId, "logged") !== undefined
          ? { sex: athlete.sex, records: before }
          : { ...athlete, records: before };
      const sets = {
        performedAt: result.performedAt,
        movementResults: result.movementResults.filter((line) => line.movementId === movementId),
      };
      for (const { value, source } of recordsFromResult(sets, profile, performedAt)) {
        derive(result, { movementId, value, source });
      }
    }

    const afterSets = [...standing];
    for (const { movementId, load, reps } of heaviest) {
      const feedback = feedbackFor(result, movementId);
      if (!feedback) continue;
      const estimate = estimateOneRepMax(movementId, { ...athlete, records: afterSets }, performedAt);
      const current = estimate?.value ?? epleyOneRepMax(load ?? 0, reps && reps <= 10 ? reps : 5);
      const fromRecords = estimate !== undefined && estimate.basis !== "standards";
      const value =
        (fromRecords ? undefined : storedValue(result.id, movementId, "feedback")) ??
        (current === undefined ? undefined : applyLoadFeedback(current, feedback));
      if (value !== undefined) derive(result, { movementId, value, source: "feedback" });
    }
  }
  return derived;
}

function feedbackFor(result: WorkoutResult, movementId: string): LoadFeedback | undefined {
  return result.loadFeedback?.find((entry) => entry.movementId === movementId)?.feedback;
}

function timeOf(iso: string): number {
  return new Date(iso).getTime();
}
