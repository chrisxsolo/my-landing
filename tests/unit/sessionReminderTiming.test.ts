import { describe, expect, it } from "vitest";
import { daysUntilSession, dueSessionReminder, normalizeReminderTiming } from "@/lib/sessionReminderTiming";

describe("studio reminder timing", () => {
  const now = new Date("2026-12-12T01:00:00Z"); // Still December 11 in California.
  it.each([["2026-12-13", "48hr"], ["2026-12-12", "day-before"], ["2026-12-11", "morning-of"], ["2026-12-10", "thank-you"], ["2026-12-09", null], [null, null]])("selects the due touchpoint for %s", (date, expected) => {
    expect(dueSessionReminder(date, now)).toBe(expected);
  });
  it("counts calendar days across DST and ignores invalid dates", () => {
    expect(daysUntilSession("2026-03-09", new Date("2026-03-08T08:30:00Z"))).toBe(1);
    expect(daysUntilSession("bad", now)).toBeNull();
    expect(daysUntilSession("2026-02-31", now)).toBeNull();
  });
  it("repairs old night-before wording without changing preparation advice", () => {
    const text = "Hey Sabrina, just wanted to reach out the night before your session tomorrow. Lay your outfits out the night before.";
    expect(normalizeReminderTiming("day-before", text)).toBe("Hey Sabrina, just wanted to reach out ahead of your session tomorrow. Lay your outfits out the night before.");
    expect(normalizeReminderTiming("48hr", "Checking in tonight before your session.")).toBe("Checking in ahead of your session.");
  });
});
