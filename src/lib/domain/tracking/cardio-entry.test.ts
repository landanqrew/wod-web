import { describe, expect, it } from "vitest";
import {
  cardioMovementResult,
  createCardioEntry,
  readCardioEntry,
  readCardioTime,
} from "./cardio-entry";

const entry = { time: "45", distance: "5", distanceUnit: "mi" as const, heartRate: "128" };

describe("reading a cardio log", () => {
  it("stores seconds, whole meters and bpm", () => {
    const score = readCardioEntry(entry);
    expect(score).toEqual({ timeSeconds: 2700, totalDistance: 8047, averageHeartRate: 128 });
    expect(cardioMovementResult("run", score, 2)).toEqual({
      movementId: "run",
      duration: 2700,
      distance: 8047,
      heartRateZone: 2,
      rx: true,
    });
  });

  it.each([
    ["45", 2700],
    ["45:30", 2730],
    ["1:15:00", 4500],
    ["22.5", 1350],
    ["", undefined],
    ["0", undefined],
    ["soon", undefined],
    ["1:xx:00", undefined],
  ])("reads a time of %j", (value, seconds) => {
    expect(readCardioTime(value)).toBe(seconds);
  });

  it("needs only a time", () => {
    expect(readCardioEntry({ ...entry, distance: "", heartRate: "" })).toEqual({
      timeSeconds: 2700,
      totalDistance: undefined,
      averageHeartRate: undefined,
    });
  });

  it("says what is wrong instead of dropping a field", () => {
    expect(() => readCardioEntry({ ...entry, time: "" })).toThrow(/time/);
    expect(() => readCardioEntry({ ...entry, distance: "-2" })).toThrow(/distance/);
    expect(() => readCardioEntry({ ...entry, heartRate: "1280" })).toThrow(/heart rate/);
  });

  it("starts from the prescribed time", () => {
    expect(createCardioEntry("row", 1800)).toMatchObject({ time: "30:00", distanceUnit: "m" });
  });
});
