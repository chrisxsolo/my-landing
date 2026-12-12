import { describe, expect, it } from "vitest";
import { emailDay, readSchedule } from "@/lib/emailSchedule";
import { normalizeExtractedFacts } from "@/lib/extension/sessionFacts";

describe("date and time in the source email", () => {
  const options = { messageDates: ["2026-12-31", "2027-01-03"], today: "2028-05-01",
    messages: [{ body: "tomorrow at noon or 6–7 pm", direction: "client" }, { body: "in two days", direction: "photographer" }] };

  it("resolves tomorrow at year end from the proposal, even when the model miscounts", () => {
    const facts = normalizeExtractedFacts({
      date_text: "tomorrow", date_message: 1, date: "2027-01-04", date_status: "confirmed",
      time_text: "noon", time_message: 1, time: "12:00 AM", time_status: "confirmed",
    }, options);
    expect(facts).toMatchObject({ date: "2027-01-01", date_status: "proposed", time: "12:00 PM", time_status: "confirmed" });
  });

  it("keeps both ends of a time range and preserves its standing", () => {
    const facts = normalizeExtractedFacts({
      date_text: "in two days", date_message: 2, date_status: "proposed",
      time_text: "6–7 pm", time_message: 1, time_status: "proposed",
    }, options);
    expect(facts).toMatchObject({ date: "2027-01-05", time: "6:00 PM - 7:00 PM", time_status: "proposed" });
  });
});

describe("email schedule safeguards", () => {
  it.each([
    ["next Saturday", "2026-11-21"], ["the day after tomorrow", "2026-11-14"],
    ["the first Saturday of December", "2026-12-05"], ["May twenty third", "2027-05-23"],
    ["Friday the 13th", "2026-11-13"], ["two weeks from today", "2026-11-26"],
    ["late May", null], ["June 3-5", null], ["Feb 29", "2028-02-29"], ["29th Nov", "2026-11-29"], ["7/24", "2027-07-24"],
    ["next week", null], ["this weekend", null], ["February 30", null], ["May 3 or 4", null],
  ])("interprets %s only when it names a day", (phrase, date) => {
    expect(emailDay(phrase, "2026-11-12")).toBe(date);
  });

  it.each([
    ["quarter past six pm", "18:15"], ["half past four in the afternoon", "16:30"],
    ["six thirty pm", "18:30"], ["ten minutes to six pm", "17:50"],
  ])("reads the exact written time %s", (phrase, expected) => {
    const result = readSchedule({ time_text: phrase, time_message: 1 }, [{ body: phrase, day: "2026-10-01" }]);
    expect(result.time).toBe(expected);
  });

  it.each(["half past four", "before six pm", "at 4", "4:30", "morning", "golden hour", "1/2 hour", "3pm EST", "4 or 5 pm"])("does not guess %s", (phrase) => {
    const result = readSchedule({ time_text: phrase, time_message: 1 }, [{ body: phrase, day: "2026-10-01" }]);
    expect(result.time).toBeNull();
  });

  it.each([["March 14, 2027", "2:30 am"], ["November 7, 2027", "1:30 am"]])("rejects a DST gap or fold on %s", (date, time) => {
    const result = readSchedule({ date_text: date, date_message: 1, time_text: time, time_message: 2 }, [
      { body: date, day: "2026-11-01" }, { body: time, day: "2026-11-02" },
    ]);
    expect(result).toMatchObject({ time: null, instant: null });
  });

  it("does not accept an unsupported schedule as confirmed for documents", () => {
    const facts = normalizeExtractedFacts({
      date_text: "May 1", date_message: 1, date_status: "confirmed", time: "5:00 PM", time_status: "confirmed",
    }, { messageDates: ["2027-02-01"], messages: [{ direction: "client", body: "May 12" }] });
    expect(facts.date_status).not.toBe("confirmed");
    expect(facts.time_status).not.toBe("confirmed");
  });
});
