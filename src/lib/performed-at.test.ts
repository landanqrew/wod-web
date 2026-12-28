import { describe, expect, it } from "vitest";
import { localDateOf, onLocalDate } from "./performed-at";

const at = (...parts: [number, number, number, number, number, number]) => new Date(...parts).toISOString();
const performed = at(2026, 5, 9, 18, 42, 7);
const now = new Date(2026, 5, 12, 8, 0, 0);

describe("moving a result to another day", () => {
  it("leaves the exact time alone when the day is unchanged", () => {
    expect(onLocalDate(performed, localDateOf(performed), now)).toBe(performed);
  });

  it("keeps the time of day", () => {
    expect(onLocalDate(performed, "2026-05-31", now)).toBe(at(2026, 4, 31, 18, 42, 7));
  });

  it("stops at now", () => {
    expect(onLocalDate(performed, "2026-06-12", now)).toBe(now.toISOString());
  });
});
