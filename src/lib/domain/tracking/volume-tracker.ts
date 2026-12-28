import type { WorkoutResult } from "../models/workout-result";
import { filterByDateRange } from "./history";
import { countSessions, groupBySession } from "./sessions";
import { movementResultVolume } from "./movement-results";

/**
 * Summary of training volume for a period.
 */
export interface VolumeSummary {
  /** Date range covered */
  startDate: string;
  endDate: string;
  /** Sessions logged; one with several Segments counts once */
  totalWorkouts: number;
  /** Sessions with every Segment done Rx */
  rxWorkouts: number;
  /** Total training load (sum of all load * reps * sets across all movements) */
  totalVolumeLbs: number;
  /** Average RPE across all workouts (where reported) */
  averageRpe: number | null;
  /** Breakdown by movement ID */
  movementBreakdown: MovementVolume[];
  /** Workouts per day of week (0=Sunday) */
  dayDistribution: number[];
}

/**
 * Volume data for a single movement across the period.
 */
export interface MovementVolume {
  movementId: string;
  /** Total sets performed */
  totalSets: number;
  /** Total reps across all workouts */
  totalReps: number;
  /** Heaviest load used */
  maxLoad: number;
  /** Average load used (where applicable) */
  averageLoad: number | null;
}

/**
 * Computes training volume and intensity summaries from workout results.
 */
export class VolumeTracker {
  /** @param results the athlete's full logged history (newest-first or any order) */
  constructor(private results: WorkoutResult[]) {}

  /**
   * Compute a volume summary for an athlete over a date range.
   */
  summarize(startDate: string, endDate: string): VolumeSummary {
    const results = filterByDateRange(this.results, startDate, endDate);

    const movementMap = new Map<string, {
      totalSets: number;
      totalReps: number;
      maxLoad: number;
      loads: number[];
    }>();

    let totalVolumeLbs = 0;
    const rpeValues: number[] = [];
    const dayDistribution = new Array(7).fill(0);

    for (const [first] of groupBySession(results)) {
      dayDistribution[new Date(first.performedAt).getUTCDay()]++;
    }

    for (const result of results) {
      if (result.rpe !== undefined) rpeValues.push(result.rpe);

      // Process movement results
      for (const mr of result.movementResults) {
        const existing = movementMap.get(mr.movementId) ?? {
          totalSets: 0,
          totalReps: 0,
          maxLoad: 0,
          loads: [],
        };

        existing.totalSets += mr.sets ?? 1;
        existing.totalReps += (mr.reps ?? 0) * (mr.sets ?? 1);

        if (mr.load !== undefined && mr.load > 0) {
          existing.maxLoad = Math.max(existing.maxLoad, mr.load);
          existing.loads.push(mr.load);
          totalVolumeLbs += movementResultVolume(mr);
        }

        movementMap.set(mr.movementId, existing);
      }
    }

    const movementBreakdown: MovementVolume[] = [];
    for (const [movementId, data] of movementMap) {
      movementBreakdown.push({
        movementId,
        totalSets: data.totalSets,
        totalReps: data.totalReps,
        maxLoad: data.maxLoad,
        averageLoad:
          data.loads.length > 0
            ? Math.round(
                data.loads.reduce((a, b) => a + b, 0) / data.loads.length
              )
            : null,
      });
    }

    // Sort by total reps descending (most-used movements first)
    movementBreakdown.sort((a, b) => b.totalReps - a.totalReps);

    return {
      startDate,
      endDate,
      totalWorkouts: countSessions(results),
      rxWorkouts: groupBySession(results).filter((session) => session.every(({ rx }) => rx)).length,
      totalVolumeLbs,
      averageRpe:
        rpeValues.length > 0
          ? Math.round(
              (rpeValues.reduce((a, b) => a + b, 0) / rpeValues.length) * 10
            ) / 10
          : null,
      movementBreakdown,
      dayDistribution,
    };
  }

  /**
   * Convenience: summarize the last 7 days.
   */
  weekSummary(): VolumeSummary {
    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - 7);
    return this.summarize(start.toISOString(), end.toISOString());
  }

  /**
   * Convenience: summarize the last 30 days.
   */
  monthSummary(): VolumeSummary {
    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - 30);
    return this.summarize(start.toISOString(), end.toISOString());
  }
}
