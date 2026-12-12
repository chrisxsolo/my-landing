import { expect, it } from "vitest";
import { buildAdminDayRange } from "@/lib/analytics/adminDayRange";
import { buildRelativePeriod, paymentMatchesPeriod } from "@/lib/paymentAnalytics";
import { buildComparisonPeriod, buildPresetPeriod } from "@/lib/revenue/periods";
import { localDateTime, parseJournalEntry } from "@/app/admin/blog/blogFormHelpers";
import { parseToIsoDate } from "@/app/admin/manual-payments/helpers";
import { expirationFromPolicy } from "@/lib/galleries/expiration";

it("uses San Francisco time for payment dates and year boundaries even on a UTC host", () => {
  const timestamp = "2027-01-01T07:59:59.999Z";
  expect(parseToIsoDate(timestamp)).toBe("2026-12-31");
  expect(parseToIsoDate("2027-01-01")).toBe("2027-01-01");
  const period = buildRelativePeriod("thisMonth", new Date(timestamp));
  expect(period.label).toBe("December 2026");
  expect(paymentMatchesPeriod({ paid_at: timestamp }, period)).toBe(true);
  expect(paymentMatchesPeriod({ paid_at: "2027-01-01" }, period)).toBe(false);
  expect(buildPresetPeriod("ytd", new Date(timestamp)).end?.toISOString()).toBe(timestamp);
});
it("handles both daylight saving changes in daily and comparison reports", () => {
  const spring = buildAdminDayRange(new Date("2026-03-09T16:00Z"), 1);
  expect(spring.currStart.toISOString()).toBe("2026-03-08T08:00:00.000Z");
  expect(spring.currEnd.toISOString()).toBe("2026-03-09T06:59:59.999Z");
  const fall = buildAdminDayRange(new Date("2026-11-02T16:00Z"), 1);
  expect(fall.currEnd.toISOString()).toBe("2026-11-02T07:59:59.999Z");
  const period = buildPresetPeriod("custom", new Date(), { start: "2026-11-01", end: "2026-11-02" });
  expect(buildComparisonPeriod(period, "prevPeriod")?.start?.toISOString()).toBe("2026-10-30T07:00:00.000Z");
});
it("shows local publication times without shifting a pasted wall time", () => {
  expect(localDateTime(new Date("2026-07-01T02:00Z"))).toBe("2026-06-30T19:00");
  expect(parseJournalEntry("Example\nJune 30, 2026 at 7:00 pm\nStory").published_at).toBe("2026-06-30T19:00");
});
it("keeps the gallery expiry hour through DST", () => {
  expect(expirationFromPolicy("30d", new Date("2026-03-01T17:21:15Z"))).toBe("2026-03-31T16:21:15.000Z");
});
