import { describe, expect, it } from "vitest";
import { Sex, TrainingExperience } from "../models/athlete";
import { ScoreType } from "../models/workout";
import type { PersonalRecord, WorkoutResult } from "../models/workout-result";
import { currentOneRepMax, liftsEstimatedFrom, type OneRepMaxRecord } from "../strength/one-rep-max";
import { rebuildOneRepMaxes, rebuildPersonalRecords } from "./rebuild-records";

const day = (n: number) => `2026-06-${String(n).padStart(2, "0")}T12:00:00.000Z`;

function lift(on: number, movementId: string, load: number, reps = 5, extra: Partial<WorkoutResult> = {}): WorkoutResult {
  return {
    id: `res_${on}_${load}`,
    athleteId: "ath",
    workoutId: `wod_${on}`,
    performedAt: day(on),
    scoreType: ScoreType.None,
    rx: true,
    movementResults: [{ movementId, load, reps, rx: true }],
    ...extra,
  };
}

function replay(
  results: WorkoutResult[],
  { fixed = [] as OneRepMaxRecord[], movementId = "bench_press", athlete = {}, already = false } = {},
) {
  return rebuildOneRepMaxes({
    results,
    fixed,
    athlete: { sex: Sex.Male, ...athlete },
    movementIds: new Set(liftsEstimatedFrom(movementId)),
    alreadyEstimated: () => already,
  });
}

describe("rebuildPersonalRecords", () => {
  it("awards PRs by the day lifted, linking each to the one it beat", () => {
    const prs = rebuildPersonalRecords(
      [lift(1, "bench_press", 185), lift(2, "bench_press", 175), lift(3, "bench_press", 205)],
      [],
      () => true,
    );
    expect(prs.map(({ value, previousValue }) => [value, previousValue])).toEqual([
      [185, undefined],
      [205, 185],
    ]);
  });

  it("measures results only against fixed records that came before them", () => {
    const fixed: PersonalRecord = {
      id: "pr_old",
      athleteId: "ath",
      referenceId: "bench_press",
      referenceType: "movement",
      category: "heaviest_load",
      value: 200,
      unit: "lbs",
      achievedAt: day(2),
    };
    const prs = rebuildPersonalRecords(
      [lift(1, "bench_press", 185), lift(3, "bench_press", 195), lift(4, "bench_press", 210)],
      [fixed],
      () => true,
    );
    expect(prs.map(({ value, previousValue }) => [value, previousValue])).toEqual([
      [185, undefined],
      [210, 200],
    ]);
  });
});

describe("rebuildOneRepMaxes", () => {
  it("keeps the better earlier lift as the current value", () => {
    const records = replay([lift(1, "bench_press", 205, 3), lift(8, "bench_press", 185, 3)]);
    expect(records).toHaveLength(1);
    expect(currentOneRepMax(records, "bench_press", new Date(day(10)))).toBe(226);
  });

  it("applies feedback after the sets it was about, and later lifts after that", () => {
    const records = replay([
      lift(1, "bench_press", 200, 1, { loadFeedback: [{ movementId: "bench_press", feedback: "too_heavy" }] }),
      lift(1, "bench_press", 190, 1, { id: "res_same_time" }),
    ]);
    expect(records.map(({ value, source }) => [value, source])).toEqual([
      [200, "logged"],
      [184, "feedback"],
      [190, "logged"],
    ]);
    expect(currentOneRepMax([...records].reverse(), "bench_press", new Date(day(2)))).toBe(190);
  });

  it("starts an estimate from feedback alone when the set was too long for one", () => {
    const feedback = [{ movementId: "bench_press", feedback: "too_light" as const }];
    const [record] = replay([lift(1, "bench_press", 100, 15, { loadFeedback: feedback })]);
    expect(record).toMatchObject({ source: "feedback", value: Math.round(117 * 1.05) });
  });

  it("lets a typed-in max in the middle win over lifts before it", () => {
    const fixed: OneRepMaxRecord[] = [
      { movementId: "bench_press", value: 180, source: "reported", recordedAt: day(5) },
    ];
    const records = replay([lift(1, "bench_press", 200, 1), lift(6, "bench_press", 170, 1)], { fixed });
    expect(records.map(({ value }) => value)).toEqual([200]);
    expect(currentOneRepMax([...records, ...fixed], "bench_press", new Date(day(7)))).toBe(180);
  });

  it("rebuilds lifts that a key lift's estimate was hiding", () => {
    const close = lift(2, "close_grip_bench_press", 150, 1);
    expect(replay([lift(1, "bench_press", 1850, 1), close])).toHaveLength(1);
    expect(replay([lift(1, "bench_press", 150, 1), close]).map(({ movementId }) => movementId)).toEqual([
      "bench_press",
      "close_grip_bench_press",
    ]);
  });

  it("does not hold an old estimate to strength standards entered since", () => {
    const athlete = { experience: TrainingExperience.Experienced, bodyweight: 200 };
    const old = [lift(1, "bench_press", 135, 1)];
    expect(replay(old, { athlete })).toEqual([]);
    expect(replay(old, { athlete, already: true })).toMatchObject([{ value: 135 }]);
  });
});
