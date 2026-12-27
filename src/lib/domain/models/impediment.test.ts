import { describe, expect, it } from "vitest";
import { impedimentsActiveOn, impedimentStatusOn } from "./impediment";

const today = "2026-08-21";

describe("Impediment dates", () => {
  it.each([
    ["open-ended", { startDate: "2026-08-01" }, "active"],
    ["dated around today", { startDate: "2026-08-01", endDate: "2026-09-01" }, "active"],
    ["starting today", { startDate: today }, "active"],
    ["ending today", { startDate: "2026-08-01", endDate: today }, "active"],
    ["one day only", { startDate: today, endDate: today }, "active"],
    ["ended yesterday", { startDate: "2026-08-01", endDate: "2026-08-20" }, "expired"],
    ["starting tomorrow", { startDate: "2026-08-22" }, "upcoming"],
  ])("%s", (_name, dates, status) => {
    expect(impedimentStatusOn(dates, today)).toBe(status);
  });

  it("keeps only the Impediments active on the date", () => {
    const active = { startDate: "2026-08-01" };
    const upcoming = { startDate: "2026-08-22" };
    const expired = { startDate: "2026-08-01", endDate: "2026-08-20" };

    expect(impedimentsActiveOn([expired, active, upcoming], today)).toEqual([active]);
    expect(impedimentsActiveOn([expired, active, upcoming], "2026-08-22")).toEqual([
      active,
      upcoming,
    ]);
  });
});
