import { goldenHourWindow } from "@/lib/invoiceDraft/sessionTime";
import { describe, it, expect } from "vitest";
import {
  buildGoldenHourWindow,
  goldenHourStart,
  computeSunsetUtc,
  formatLocalTime,
  goldenHourCaveat,
} from "@/lib/ai/goldenHour";

describe("computeSunsetUtc", () => {
  // Checked against published San Francisco sunset times. A minute of drift is
  // expected from sea-level geometric sunset; anything larger is a real bug.
  const cases: [string, string][] = [
    ["2026-06-21", "8:34 pm"], // summer solstice, PDT
    ["2026-12-21", "4:54 pm"], // winter solstice, PST
    ["2026-10-14", "6:34 pm"],
    ["2026-03-15", "7:16 pm"], // after the DST switch
    ["2026-11-26", "4:52 pm"], // after the switch back
  ];

  it.each(cases)("puts %s sunset at %s in San Francisco", (date, expected) => {
    const sunset = computeSunsetUtc(date);
    expect(sunset).not.toBeNull();
    expect(formatLocalTime(sunset!)).toBe(expected);
  });

  it("returns null for an unparseable date rather than an invalid Date", () => {
    expect(computeSunsetUtc("not-a-date")).toBeNull();
  });

  it("returns null above the Arctic circle in midsummer", () => {
    expect(computeSunsetUtc("2026-06-21", 78.2, 15.6)).toBeNull();
  });
});

describe("formatLocalTime", () => {
  it("writes am/pm lowercase with a space, as Chris does", () => {
    const sunset = computeSunsetUtc("2026-06-21")!;
    expect(formatLocalTime(sunset)).toMatch(/^\d{1,2}:\d{2} (am|pm)$/);
  });
});

describe("buildGoldenHourWindow", () => {
  it("recommends starting an hour before sunset, rounded to the quarter hour", () => {
    const window = buildGoldenHourWindow("2026-10-14")!;
    // Sunset stays exact because it is a fact; the start is a suggestion.
    expect(window.sunset).toBe("6:34 pm");
    expect(window.recommendedStart).toBe("5:30 pm");
  });

  it("gives one start whatever the session length: there is no separate latest start", () => {
    expect(Object.keys(buildGoldenHourWindow("2026-10-14")!).sort()).toEqual(["date", "recommendedStart", "sunset"]);
  });

  it("is the same rule the invoice and contract time uses", () => {
    for (const date of ["2026-01-09", "2026-06-21", "2026-10-14", "2026-12-17"]) {
      const sunset = computeSunsetUtc(date)!;
      expect(buildGoldenHourWindow(date)!.recommendedStart, date).toBe(formatLocalTime(goldenHourStart(sunset)));
      expect(goldenHourWindow(sunset, 30)!.start.getTime(), date).toBe(goldenHourStart(sunset).getTime());
      expect(goldenHourWindow(sunset, 90)!.start.getTime(), date).toBe(goldenHourStart(sunset).getTime());
    }
  });

  it("never suggests an odd-minute start time", () => {
    // A live eval produced "I'd suggest starting around 5:18 pm", which is not
    // a time anyone proposes. Start times must land on :00/:15/:30/:45.
    const dates = ["2026-01-09", "2026-03-15", "2026-06-21", "2026-08-02", "2026-10-26", "2026-12-21"];
    for (const date of dates) {
      expect(buildGoldenHourWindow(date)!.recommendedStart).toMatch(/:(00|15|30|45) (am|pm)$/);
    }
  });
});
