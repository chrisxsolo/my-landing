import { describe, expect, it } from "vitest";
import {
  MAX_ADMIN_DAY_OFFSET,
  MIN_ADMIN_DAY_OFFSET,
  buildAdminDayRange,
  clampAdminDayOffset,
} from "@/lib/analytics/adminDayRange";

describe("admin analytics day range", () => {
  it("builds yesterday and compares it with the preceding full day", () => {
    const range = buildAdminDayRange(new Date("2026-06-18T22:30:00Z"), 1);

    expect(range.currStart).toEqual(new Date("2026-06-17T07:00:00Z"));
    expect(range.currEnd).toEqual(new Date("2026-06-18T06:59:59.999Z"));
    expect(range.prevStart).toEqual(new Date("2026-06-16T07:00:00Z"));
    expect(range.prevEnd).toEqual(new Date("2026-06-17T06:59:59.999Z"));
    expect(range.periodLabel).toBe("Wed, Jun 17");
    expect(range.trendLabel).toBe("the previous day (Tue, Jun 16)");
  });

  it("supports seven completed days and clamps navigation", () => {
    const range = buildAdminDayRange(new Date("2026-06-18T22:30:00Z"), 7);

    expect(range.currStart).toEqual(new Date("2026-06-11T07:00:00Z"));
    expect(clampAdminDayOffset(0)).toBe(MIN_ADMIN_DAY_OFFSET);
    expect(clampAdminDayOffset(8)).toBe(MAX_ADMIN_DAY_OFFSET);
  });
});
