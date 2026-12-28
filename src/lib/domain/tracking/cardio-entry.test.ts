import { describe, expect, it } from "vitest";
import {
  cardioEntryFromResult,
  cardioMovementResult,
  changeCardioMovement,
  createCardioEntry,
  readCardioEntry,
  readCardioTime,
} from "./cardio-entry";
import { movementResultSchema } from "@/lib/validation";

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

  it("accepts a very long ride, and names the field that is over the limit", () => {
    const score = readCardioEntry({ ...entry, time: "9:00:00", distance: "130" });
    expect(score.totalDistance).toBe(209_215);
    expect(movementResultSchema.safeParse(cardioMovementResult("bike", score)).success).toBe(true);
    expect(() => readCardioEntry({ ...entry, distance: "700" })).toThrow(/Distance/);
    expect(() => readCardioEntry({ ...entry, time: "25:00:00" })).toThrow(/24 hours/);
  });

  it("changes the unit with the movement only while nothing depends on it", () => {
    const blank = createCardioEntry("run");
    expect(changeCardioMovement(blank, "run", "row").distanceUnit).toBe("m");
    const typed = { ...blank, distance: "5" };
    expect(changeCardioMovement(typed, "run", "row")).toEqual(typed);
    const handPicked = { ...blank, distanceUnit: "km" as const };
    expect(changeCardioMovement(handPicked, "run", "walk")).toEqual(handPicked);
  });

  it("starts from the prescribed time", () => {
    expect(createCardioEntry("row", 1800)).toMatchObject({ time: "30:00", distanceUnit: "m" });
  });
});

describe("reopening a logged cardio workout", () => {
  it.each([
    ["run", 8047, "5"],
    ["run", 5000, "3.107"],
    ["row", 5000, "5000"],
  ])("shows a %s of %i m as %s and saves it back unchanged", (movementId, totalDistance, distance) => {
    const score = { timeSeconds: 2712, totalDistance, averageHeartRate: 128 };
    const entry = cardioEntryFromResult(movementId, score);
    expect(entry).toMatchObject({ time: "45:12", distance, heartRate: "128" });
    expect(readCardioEntry(entry)).toEqual(score);
  });
});
