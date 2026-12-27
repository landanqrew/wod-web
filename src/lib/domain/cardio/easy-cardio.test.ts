import { describe, expect, it } from "vitest";
import { ScoreType, WorkoutFormat, type HeartRateZone } from "../models/workout";
import type { WorkoutResult } from "../models/workout-result";
import { FatigueTracker, muscleLoadAdvice } from "../tracking/fatigue-tracker";
import { BiasDetector } from "../tracking/bias-detector";
import { isEasyCardio, zone2Minutes } from "./easy-cardio";

const DAY = 86_400_000;

function result(daysAgo: number, overrides: Partial<WorkoutResult>): WorkoutResult {
  return {
    id: `r_${Math.random()}`,
    athleteId: "ath",
    workoutId: "wod",
    performedAt: new Date(Date.now() - daysAgo * DAY - 60_000).toISOString(),
    scoreType: ScoreType.Load,
    rx: true,
    movementResults: [],
    ...overrides,
  };
}

const lift = (daysAgo: number, rpe = 8.5) => result(daysAgo, { rpe });
const run = (daysAgo: number, heartRateZone?: HeartRateZone, rpe?: number, minutes = 45) =>
  result(daysAgo, {
    scoreType: ScoreType.Cardio,
    timeSeconds: minutes * 60,
    rpe,
    movementResults: [{ movementId: "run", heartRateZone, rx: true }],
  });

describe("easy cardio", () => {
  it.each<[HeartRateZone | undefined, number | undefined, boolean]>([
    [1, undefined, true],
    [2, undefined, true],
    [2, 6, true],
    [2, 7, false],
    [3, 2, false],
    [undefined, 4, true],
    [undefined, 5, false],
    [undefined, undefined, false],
  ])("zone %s at RPE %s: %s", (zone, rpe, easy) => {
    expect(isEasyCardio(run(0, zone, rpe))).toBe(easy);
  });

  it("never applies to other workouts, however light", () => {
    expect(isEasyCardio(lift(0, 1))).toBe(false);
  });
});

describe("weekly Zone 2 minutes", () => {
  it("adds only Zone 2 from the last 7 days", () => {
    const results = [
      run(0, 2),
      run(6, 2, 3, 30),
      run(8, 2), // too old
      run(1, 1), // not Zone 2
      run(1, 4),
      run(1, 2, 9), // turned out hard
      run(-1, 2), // in the future
      lift(1),
    ];
    expect(zone2Minutes(results)).toBe(75);
    expect(zone2Minutes([])).toBe(0);
  });
});

describe("Fatigue with easy cardio", () => {
  // Four lifting days a week for four weeks.
  const lifting = [0, 1, 2, 3].flatMap((week) => [1, 2, 4, 6].map((day) => lift(week * 7 + day)));
  const zone2Week = [run(0, 2, 3), run(3, 2, 3), run(5, 2, 3)];
  const report = (results: WorkoutResult[]) => new FatigueTracker(results).analyze();

  it("reads the same with or without three Zone 2 sessions", () => {
    const { recentWorkoutCount: before, ...without } = report(lifting);
    const { recentWorkoutCount: after, ...withCardio } = report([...lifting, ...zone2Week]);
    expect(withCardio).toEqual(without);
    expect(after).toBe(before + 3);
    expect(withCardio.insights.map(({ category }) => category)).not.toContain("overreaching");
  });

  it("doesn't call for rest days over easy finishers", () => {
    const daily = Array.from({ length: 14 }, (_, day) => day);
    const frequency = (finisherZone: HeartRateZone) =>
      new BiasDetector(daily.flatMap((day) => [lift(day), run(day, finisherZone)]), [])
        .analyze(14)
        .insights.filter(({ category }) => category === "frequency");
    expect(frequency(2)).toEqual([]);
    expect(frequency(4)).toHaveLength(1);
  });

  it("still counts hard cardio", () => {
    const hardWeek = [run(0, 4, 9), run(3, 4, 9), run(5, 4, 9)];
    expect(report([...lifting, ...hardWeek]).insights.map(({ category }) => category)).toContain(
      "overreaching",
    );
  });

  it("doesn't warn that yesterday's easy run worked today's muscles", () => {
    const squats = {
      id: "w",
      name: "Squats",
      format: WorkoutFormat.Strength,
      movements: [{ movementId: "back_squat", reps: 5 }],
      scoreType: ScoreType.Load,
      isBenchmark: false,
    };
    const today = new Date().toISOString().slice(0, 10);
    expect(muscleLoadAdvice(squats, [run(1, 2)], today)).toEqual([]);
    expect(muscleLoadAdvice(squats, [run(1, 4)], today)).not.toEqual([]);
  });
});
