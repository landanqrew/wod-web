import { describe, expect, it } from "vitest";
import { Sex, TrainingExperience } from "../models/athlete";
import { getMovementOrThrow } from "../movements/library";
import {
  applyLoadFeedback,
  currentOneRepMax,
  epleyOneRepMax,
  estimateOneRepMax,
  loadAtPercent,
  recordsFromResult,
  type OneRepMaxRecord,
  type StrengthProfile,
} from "./one-rep-max";

const now = new Date("2026-12-23T12:00:00Z");
const record = (
  movementId: string,
  value: number,
  recordedAt = "2026-12-01T00:00:00Z",
  source: OneRepMaxRecord["source"] = "reported",
): OneRepMaxRecord => ({ movementId, value, source, recordedAt });
const profile = (overrides: Partial<StrengthProfile> = {}): StrengthProfile => ({
  sex: Sex.Male,
  records: [],
  ...overrides,
});

describe("epleyOneRepMax", () => {
  it("estimates from sets of 10 reps or fewer", () => {
    expect(epleyOneRepMax(225, 1)).toBe(225);
    expect(epleyOneRepMax(225, 5)).toBe(263);
    expect(epleyOneRepMax(100, 10)).toBe(133);
  });

  it("refuses longer sets and empty loads", () => {
    expect(epleyOneRepMax(100, 11)).toBeUndefined();
    expect(epleyOneRepMax(0, 5)).toBeUndefined();
    expect(epleyOneRepMax(100, 0)).toBeUndefined();
  });
});

describe("currentOneRepMax", () => {
  it("uses the latest record, so feedback can lower it", () => {
    const records = [
      record("back_squat", 300, "2026-10-01T00:00:00Z"),
      record("back_squat", 276, "2026-12-01T00:00:00Z", "feedback"),
    ];
    expect(currentOneRepMax(records, "back_squat", now)).toBe(276);
  });

  it("ages out records older than a year", () => {
    expect(
      currentOneRepMax([record("back_squat", 300, "2025-06-01T00:00:00Z")], "back_squat", now),
    ).toBeUndefined();
  });
});

describe("estimateOneRepMax", () => {
  it("prefers the athlete's own record for the Movement", () => {
    const estimate = estimateOneRepMax(
      "front_squat",
      profile({ records: [record("front_squat", 200), record("back_squat", 300)] }),
      now,
    );
    expect(estimate).toEqual({ value: 200, basis: "record" });
  });

  it("derives a lift from the key lift it relates to", () => {
    const estimate = estimateOneRepMax(
      "front_squat",
      profile({ records: [record("back_squat", 300)] }),
      now,
    );
    expect(estimate).toEqual({ value: 255, basis: "key_lift" });
  });

  it("falls back to strength standards from experience and bodyweight", () => {
    const estimate = estimateOneRepMax(
      "back_squat",
      profile({ experience: TrainingExperience.Some, bodyweight: 200 }),
      now,
    );
    expect(estimate).toEqual({ value: 250, basis: "standards" });
  });

  it("assumes a typical bodyweight when only experience is known", () => {
    const estimate = estimateOneRepMax(
      "deadlift",
      profile({ sex: Sex.Female, experience: TrainingExperience.New }),
      now,
    );
    expect(estimate).toEqual({ value: 98, basis: "standards" });
  });

  it("knows nothing without records, experience or bodyweight", () => {
    expect(estimateOneRepMax("back_squat", profile(), now)).toBeUndefined();
  });

  it("has no model for conditioning or isolation lifts", () => {
    const strong = profile({ records: [record("back_squat", 300), record("bench_press", 200)] });
    expect(estimateOneRepMax("wall_ball_shot", strong, now)).toBeUndefined();
    expect(estimateOneRepMax("dumbbell_curl", strong, now)).toBeUndefined();
  });
});

describe("loadAtPercent", () => {
  it("rounds down to a 5 lb step", () => {
    expect(loadAtPercent(263, 75, getMovementOrThrow("back_squat"))).toBe(195);
  });

  it("never goes below an empty barbell", () => {
    expect(loadAtPercent(50, 50, getMovementOrThrow("back_squat"))).toBe(45);
    expect(loadAtPercent(10, 50, getMovementOrThrow("dumbbell_press"))).toBe(5);
  });
});

describe("applyLoadFeedback", () => {
  it("nudges the One Rep Max up or down", () => {
    expect(applyLoadFeedback(300, "too_light")).toBe(315);
    expect(applyLoadFeedback(300, "too_heavy")).toBe(276);
    expect(applyLoadFeedback(300, "just_right")).toBeUndefined();
  });
});

describe("recordsFromResult", () => {
  const result = (movementResults: { movementId: string; load?: number; reps?: number }[]) => ({
    performedAt: "2026-12-22T18:00:00Z",
    movementResults: movementResults.map((m) => ({ ...m, rx: true })),
  });

  it("records an Epley estimate that beats the athlete's own", () => {
    const records = recordsFromResult(
      result([{ movementId: "back_squat", load: 245, reps: 5 }]),
      profile({ records: [record("back_squat", 250)] }),
      now,
    );
    expect(records).toEqual([
      { movementId: "back_squat", value: 286, source: "logged", recordedAt: "2026-12-22T18:00:00Z" },
    ]);
  });

  it("ignores estimates below the athlete's own record", () => {
    expect(
      recordsFromResult(
        result([{ movementId: "back_squat", load: 135, reps: 5 }]),
        profile({ records: [record("back_squat", 250)] }),
        now,
      ),
    ).toEqual([]);
  });

  it("never lowers an estimate, even a derived one", () => {
    // Untouched prefill: 75% of the derived 255 front squat, logged for 5.
    expect(
      recordsFromResult(
        result([{ movementId: "front_squat", load: 190, reps: 5 }]),
        profile({ records: [record("back_squat", 300)] }),
        now,
      ),
    ).toEqual([]);
  });

  it("records a first estimate when nothing else is known", () => {
    const records = recordsFromResult(
      result([{ movementId: "front_squat", load: 135, reps: 5 }]),
      profile(),
      now,
    );
    expect(records.map(({ value }) => value)).toEqual([158]);
  });

  it("skips long sets, missing loads and lifts without a model", () => {
    expect(
      recordsFromResult(
        result([
          { movementId: "back_squat", load: 135, reps: 15 },
          { movementId: "deadlift", reps: 5 },
          { movementId: "wall_ball_shot", load: 20, reps: 5 },
        ]),
        profile(),
        now,
      ),
    ).toEqual([]);
  });
});
