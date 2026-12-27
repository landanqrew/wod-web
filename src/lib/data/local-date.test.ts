import { beforeEach, describe, expect, it, vi } from "vitest";
import { getLocalToday } from "./local-date";

const cookie = vi.hoisted(() => ({ timeZone: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (cookie.timeZone === undefined ? undefined : { value: cookie.timeZone }),
  }),
}));

describe("getLocalToday", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-22T02:00:00Z"));
    return () => vi.useRealTimers();
  });

  it.each([
    ["America/Chicago", "2026-08-21"],
    ["Asia/Tokyo", "2026-08-22"],
    [undefined, "2026-08-22"],
    ["Not/AZone", "2026-08-22"],
  ])("resolves today for %s", async (timeZone, expected) => {
    cookie.timeZone = timeZone;
    await expect(getLocalToday()).resolves.toBe(expected);
  });
});
