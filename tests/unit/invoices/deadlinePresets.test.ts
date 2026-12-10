// Quick deadlines: "in N days" means N calendar days after today on the
// studio's calendar (America/Los_Angeles), whatever timezone the browser is
// in and whatever the clock does at midnight, a DST change or a month end.

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addCalendarDays, businessToday, DEADLINE_PRESET_DAYS, deadlineInDays, deadlinePresets, parseCustomDays,
} from "@/lib/invoices/deadlinePresets";

const at = (iso: string) => new Date(iso);

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("addCalendarDays", () => {
  it("adds whole calendar days", () => {
    expect(addCalendarDays("2026-12-09", 3)).toBe("2026-12-12");
    expect(addCalendarDays("2026-12-09", 14)).toBe("2026-12-23");
  });

  it("rolls over a month and a year", () => {
    expect(addCalendarDays("2027-01-29", 3)).toBe("2027-02-01");
    expect(addCalendarDays("2026-12-28", 7)).toBe("2027-01-04");
  });

  it("knows leap years", () => {
    expect(addCalendarDays("2028-02-26", 3)).toBe("2028-02-29");
    expect(addCalendarDays("2028-02-26", 4)).toBe("2028-03-01");
    expect(addCalendarDays("2027-02-26", 3)).toBe("2027-03-01");
  });

  it("is not thrown off by a daylight-saving change", () => {
    // Clocks go forward on 2027-03-14 and back on 2027-11-07 in Los Angeles.
    expect(addCalendarDays("2027-03-12", 3)).toBe("2027-03-15");
    expect(addCalendarDays("2027-11-05", 3)).toBe("2027-11-08");
    expect(addCalendarDays("2027-11-01", 14)).toBe("2027-11-15");
  });
});

describe("businessToday", () => {
  it("is the Los Angeles date, not the UTC date", () => {
    // 07:30 UTC on the 10th is still 23:30 on the 9th in Los Angeles (PST).
    expect(businessToday(at("2026-12-10T07:30:00Z"))).toBe("2026-12-09");
    expect(businessToday(at("2026-12-10T08:00:00Z"))).toBe("2026-12-10");
  });

  it("follows daylight time in summer", () => {
    // PDT is UTC-7: 06:59 UTC is 23:59 the day before, 07:00 UTC is midnight.
    expect(businessToday(at("2027-07-01T06:59:59Z"))).toBe("2027-06-30");
    expect(businessToday(at("2027-07-01T07:00:00Z"))).toBe("2027-07-01");
  });

  it("does not depend on the machine's own timezone", () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    expect(businessToday(at("2026-12-10T07:30:00Z"))).toBe("2026-12-09");
    vi.stubEnv("TZ", "Pacific/Kiritimati");
    expect(businessToday(at("2026-12-10T07:30:00Z"))).toBe("2026-12-09");
  });

  it("reads the clock when none is given", () => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-12-10T07:59:59Z"));
    expect(businessToday()).toBe("2026-12-09");
    vi.setSystemTime(at("2026-12-10T08:00:00Z"));
    expect(businessToday()).toBe("2026-12-10");
  });
});

describe("deadlineInDays", () => {
  it("counts from the Los Angeles date just before and just after midnight", () => {
    expect(deadlineInDays(3, at("2026-12-10T07:59:59Z"))).toBe("2026-12-12");
    expect(deadlineInDays(3, at("2026-12-10T08:00:00Z"))).toBe("2026-12-13");
  });

  it("crosses the spring and autumn clock changes as calendar days, not hours", () => {
    // 23:30 PST on 2027-03-13, the night before clocks go forward.
    expect(deadlineInDays(3, at("2027-03-14T07:30:00Z"))).toBe("2027-03-16");
    // 00:30 PDT on 2027-11-07, the morning clocks go back.
    expect(deadlineInDays(7, at("2027-11-07T07:30:00Z"))).toBe("2027-11-14");
  });

  it("crosses a year end and a leap day", () => {
    expect(deadlineInDays(14, at("2026-12-25T20:00:00Z"))).toBe("2027-01-08");
    expect(deadlineInDays(4, at("2028-02-26T20:00:00Z"))).toBe("2028-03-01");
  });
});

describe("deadlinePresets", () => {
  it("offers 3, 4, 6, 7 and 14 days, in that order, each with its date", () => {
    expect(DEADLINE_PRESET_DAYS).toEqual([3, 4, 6, 7, 14]);
    expect(deadlinePresets("2026-12-09")).toEqual([
      { days: 3, label: "In 3 days", date: "2026-12-12" },
      { days: 4, label: "In 4 days", date: "2026-12-13" },
      { days: 6, label: "In 6 days", date: "2026-12-15" },
      { days: 7, label: "In 7 days", date: "2026-12-16" },
      { days: 14, label: "In 14 days", date: "2026-12-23" },
    ]);
  });
});

describe("parseCustomDays", () => {
  it("reads a positive whole number of days", () => {
    expect(parseCustomDays("10")).toBe(10);
    expect(parseCustomDays(" 1 ")).toBe(1);
    expect(parseCustomDays("365")).toBe(365);
  });

  it("refuses anything else", () => {
    for (const text of ["", "0", "-3", "2.5", "abc", "1e2", "366", "٣"]) expect(parseCustomDays(text)).toBeNull();
  });
});
