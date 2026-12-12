import { expect, it } from "vitest";
import { readSchedule, scheduleMessages } from "@/lib/emailSchedule";
import { formatClientSessionDateTime, toClientSessionDTO, type ClientSessionRow } from "@/lib/clientSessions";
import { buildClientSessionDateTime } from "@/lib/clientSessionInquirySeed";
import { assessReply } from "@/lib/ai/replyBrief";
import { buildEmailContext } from "@/lib/ai/buildEmailContext";
import { buildVolatileSystem } from "@/lib/ai/emailPrompt";
import { validateEmailDraft } from "@/lib/ai/validateEmailDraft";
import { inquiry, message, AVAILABILITY, NOW } from "./ai/fixtures";

it("distinguishes the same UTC timestamp used for a calendar day and a real Pacific evening", () => {
  const session_date = "2027-04-24T00:00:00+00:00";
  const display = (session_day: string | null) => formatClientSessionDateTime(
    toClientSessionDTO({ session_date, session_day } as ClientSessionRow).sessionDate);
  expect(display("2027-04-24")).toBe("Apr 24, 2027");
  expect(display(null)).toMatch(/Apr 23, 2027.*5:00 PM/);
  expect(buildClientSessionDateTime("2026-12-17", null, "around sunset, 2 outfits")).toBe("2026-12-17");
});

it("accepts meridiem spacing without changing the source or allowing substrings", () => {
  const messages = [{ body: "at 3:30pm", day: "2026-11-01" }, { body: "13:30 pm", day: "2026-11-03" }];
  const read = (time_message: number) => readSchedule({ time_text: "3:30 pm", time_message }, messages).time;
  expect(read(1)).toBe("15:30");
  expect(read(2)).toBeNull();
});

it("discards even a perfectly cited proposal after a decline and a studio acknowledgment", () => {
  const messages = scheduleMessages(["Dec 19 at 4pm", "I found another\nphotographer.", "Thank you!"].map((body, i) => ({
    body, index: i + 1, subject: "", iso: "2026-12-02T10:00:00Z", direction: i === 1 ? "CLIENT → ME" : "ME → CLIENT",
  })));
  expect(readSchedule({ date_text: "Dec 19", date_message: 1, time_text: "4 pm", time_message: 1 }, messages))
    .toMatchObject({ date: null, time: null });
});

it.each(["Hi Chris, Thanks for the reminder! I'm looking forward to it. See you tomorrow!",
  "Sounds great! Thanks for confirming you received my deposit. Looking forward to it as well. Thank you, Alex"])(
  "recognizes a courtesy reply %s", body => expect(assessReply([message(body, false)]).status).toBe("acknowledged"));

it.each(["I want to confirm the date and see if we can update the contract.", "I also would like to add a rush preview."])(
  "tracks a request without punctuation %s", body => {
    expect(assessReply([message("Thanks! " + body, false)]).questions).toEqual([body]);
  });

function context(text: string, prior = "We're set for November 21st at 3:30 pm.") {
  return buildEmailContext({ inquiry: inquiry({ message: text }), messages: [message(prior, true, 2), message(text, false)],
    availability: AVAILABILITY, now: NOW, threadLoaded: true });
}

it("does not use the open calendar to replace a session during a service follow-up", () => {
  const ctx = context("Please add the rush preview.");
  expect(buildVolatileSystem(ctx, { includeExamples: false })).not.toContain("October 26");
  expect(validateEmailDraft("I'm available October 26th instead", ctx).valid).toBe(false);
  expect(buildVolatileSystem(context("Could we reschedule? What dates are available?"))).toContain("October 26");
});

it("flags payment exceptions even when the reply contains no payment keywords", () => {
  const ctx = context("Is it okay if I send the deposit on the 16th?");
  expect(validateEmailDraft("The 16th works perfectly, no problem!", ctx).valid).toBe(false);
  expect(validateEmailDraft("I'll check on that and get back to you", ctx).valid).toBe(true);
});

it("keeps an older pricing discussion separate from today's rate card", () => {
  const ctx = context("We discussed $425. What time works and how do I pay the deposit?", "The extra outfit is $75.");
  expect(validateEmailDraft("My mini is $350", ctx).valid).toBe(false);
  expect(buildVolatileSystem(ctx, { includeExamples: false })).not.toContain("$350");
});

it("recognizes a deferred decision and keeps the owner warning", () => {
  const ctx = context("Can I send the deposit on the 18th instead?");
  const result = validateEmailDraft("Let me check on payment timing before I can say yes or no", ctx);
  expect(result.valid).toBe(true);
  expect(result.needsReview).toBe(true);
  expect(result.issues.map(i => i.type)).not.toContain("unanswered_question");
  expect(ctx.warnings.map(w => w.code)).toContain("payment_exception");
});

it("distinguishes an answer phrased differently from an omitted weather question", () => {
  const ctx = context("Can we reschedule if the weather is bad? Will photos be ready in two weeks?");
  const flags = (text: string) => validateEmailDraft(text, ctx).issues.filter(i => i.type === "unanswered_question");
  expect(flags("For heavy rain we'll agree on another date. Gallery delivery takes 14 days")).toHaveLength(0);
  expect(flags("Gallery delivery takes 14 days")).toHaveLength(1);
});

it("keeps a calendar day editable in Pacific time across daylight saving", async () => {
  const { portalScheduleInput, parsePortalSchedule } = await import("@/lib/portalSchedule");
  for (const value of ["2027-02-13", "2027-02-13T16:30", "2027-04-23T17:00"]) {
    expect(portalScheduleInput(parsePortalSchedule(value)!)).toBe(value);
  }
  expect(parsePortalSchedule("2027-03-14T02:30")).toBeUndefined();
  expect(parsePortalSchedule("2027-11-07T01:30")).toBeUndefined();
  expect(parsePortalSchedule("2027-02-30")).toBeUndefined();
});
