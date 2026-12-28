import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScoreType } from "../models/workout";
import type { WorkoutResult } from "../models/workout-result";
import { BiasDetector } from "./bias-detector";
import { FatigueTracker } from "./fatigue-tracker";
import { countSessions, groupBySession } from "./sessions";
import { VolumeTracker } from "./volume-tracker";

const NOW = new Date("2026-06-30T18:00:00Z");

function result(id: string, overrides: Partial<WorkoutResult> = {}): WorkoutResult {
  return {
    id,
    athleteId: "a",
    workoutId: `wod_${id}`,
    performedAt: "2026-06-29T12:00:00Z",
    scoreType: ScoreType.None,
    rx: true,
    movementResults: [],
    ...overrides,
  };
}

/** One session every `everyDays` days, each logged as `segments` results. */
function training(days: number, everyDays: number, segments: number, rpe: number) {
  return Array.from({ length: Math.floor(days / everyDays) }, (_, session) =>
    Array.from({ length: segments }, (_, segment) =>
      result(`${session}_${segment}`, {
        sessionGroupId: `session_${session}`,
        performedAt: new Date(
          NOW.getTime() - (session * everyDays + 1) * 86_400_000 + segment * 1_000,
        ).toISOString(),
        rpe,
      }),
    ),
  ).flat();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("sessions", () => {
  const results = [
    result("lone"),
    result("solo_1", { sessionGroupId: "solo" }),
    result("class_1", { classSessionId: "class" }),
    result("solo_2", { sessionGroupId: "solo" }),
    result("class_2", { classSessionId: "class" }),
  ];

  it("gathers a session's results, and leaves unlinked ones on their own", () => {
    expect(groupBySession(results).map((group) => group.map(({ id }) => id))).toEqual([
      ["lone"],
      ["solo_1", "solo_2"],
      ["class_1", "class_2"],
    ]);
    expect(countSessions(results)).toBe(3);
  });

  it("counts a training day once however many segments it had", () => {
    const { dayDistribution } = new VolumeTracker(
      results.filter(({ sessionGroupId }) => sessionGroupId),
    ).summarize("2026-06-01", "2026-06-30");
    expect(dayDistribution.reduce((total, count) => total + count, 0)).toBe(1);
  });

  it("counts a session as Rx only when every segment was", () => {
    const summary = new VolumeTracker([
      ...results,
      result("solo_3", { sessionGroupId: "solo", rx: false }),
    ]).summarize("2026-06-01", "2026-06-30");
    expect(summary).toMatchObject({ totalWorkouts: 3, rxWorkouts: 2 });
  });
});

describe("advice over sessions with several segments", () => {
  it("does not mistake extra segments for extra training days", () => {
    const messages = (segments: number) =>
      new FatigueTracker(training(28, 4, segments, 8)).analyze().insights.map(({ message }) => message);
    expect(messages(3)).toEqual(messages(1));
  });

  it("rates a session by its hardest segment", () => {
    const report = new FatigueTracker([
      result("lift", { sessionGroupId: "s", rpe: 6 }),
      result("metcon", { sessionGroupId: "s", rpe: 9 }),
    ]).analyze();
    expect(report.weeklyRpeAvg).toBe(9);
    expect(report.recentWorkoutCount).toBe(1);
  });

  it("does not call three two-part sessions a week more than one a day", () => {
    const report = new BiasDetector(training(30, 2, 3, 6), []).analyze(30);
    expect(report.totalWorkouts).toBe(15);
    expect(report.insights.map(({ message }) => message).join()).not.toContain("more than once per day");
  });
});
