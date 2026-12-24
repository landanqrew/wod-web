import { describe, expect, it } from "vitest";
import { GROUP_TRAINING_PAGES, MOBILE_TABS, NAV_ITEMS } from "./nav";

describe("mobile navigation", () => {
  it("reaches every page exactly once", () => {
    const reachable = [...MOBILE_TABS.flatMap(({ pages }) => pages), ...GROUP_TRAINING_PAGES];
    expect([...reachable].sort()).toEqual(NAV_ITEMS.map(({ href }) => href).sort());
  });

  it("keeps group training out of the tab bar", () => {
    const tabbed = MOBILE_TABS.flatMap(({ pages }) => pages);
    expect(tabbed.filter((href) => GROUP_TRAINING_PAGES.includes(href))).toEqual([]);
  });
});
