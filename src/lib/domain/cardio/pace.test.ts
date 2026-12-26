import { describe, expect, it } from "vitest";
import { defaultDistanceUnit, formatDistance, formatPace } from "./pace";

describe("cardio pace", () => {
  it.each([
    ["run", 45 * 60, 8046.72, "9:00 /mi"],
    ["walk", 30 * 60, 2414, "20:00 /mi"],
    ["row", 20 * 60, 5000, "2:00 /500 m"],
    ["bike_erg", 30 * 60, 15_000, "2:00 /1000 m"],
    ["swim", 30 * 60, 1500, "2:00 /100 m"],
    ["bike", 60 * 60, 24_140, "15.0 mph"],
  ])("reads %s in the units that sport uses", (movementId, seconds, meters, expected) => {
    expect(formatPace(movementId, seconds, meters)).toBe(expected);
  });

  it("carries a split that rounds up to a full minute", () => {
    expect(formatPace("row", 119.8, 500)).toBe("2:00 /500 m");
  });

  it("has no pace without both a time and a distance", () => {
    expect(formatPace("run", 1800, undefined)).toBeUndefined();
    expect(formatPace("run", undefined, 5000)).toBeUndefined();
    expect(formatPace("run", 1800, 0)).toBeUndefined();
  });

  it("shows distance in the movement's usual unit", () => {
    expect(formatDistance(8047, "run")).toBe("5 mi");
    expect(formatDistance(5000, "row")).toBe("5,000 m");
    expect(defaultDistanceUnit("swim")).toBe("m");
  });
});
