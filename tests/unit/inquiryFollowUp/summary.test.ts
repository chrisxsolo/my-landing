// The CRM navigation's view of the follow-up queue: badge count and card chips.
import { describe, expect, it } from "vitest";
import { followUpLeadAnchor, summarizeFollowUps } from "@/lib/inquiryFollowUp/summary";
import { FOLLOW_UP_STATUS, type FollowUpStatus } from "@/lib/inquiryFollowUp/types";

const DUE = "2026-12-06T18:00:00.000Z";
const row = (inquiry_id: number, status: FollowUpStatus, snoozed_until: string | null = null) =>
  ({ inquiry_id, status, due_at: DUE, snoozed_until });

describe("summarizeFollowUps", () => {
  it("counts what needs Chris: drafts, review cases, failures and stale drafts", () => {
    const summary = summarizeFollowUps([
      row(1, FOLLOW_UP_STATUS.DRAFTED), row(2, FOLLOW_UP_STATUS.NEEDS_REVIEW), row(3, FOLLOW_UP_STATUS.FAILED),
      row(4, FOLLOW_UP_STATUS.STALE), row(5, FOLLOW_UP_STATUS.WAITING), row(6, FOLLOW_UP_STATUS.SKIPPED),
    ], { enabled: true });
    expect(summary).toMatchObject({ enabled: true, actionable: 4, drafted: 1, waiting: 1 });
  });

  it("gives a card state only to leads worth a chip", () => {
    const summary = summarizeFollowUps([
      row(1, FOLLOW_UP_STATUS.WAITING), row(2, FOLLOW_UP_STATUS.SENT), row(3, FOLLOW_UP_STATUS.SKIPPED),
      row(4, FOLLOW_UP_STATUS.DISMISSED), row(5, FOLLOW_UP_STATUS.DISCARDED),
    ], { enabled: true });
    expect(Object.keys(summary.leads)).toEqual(["1", "2"]);
    expect(summary.leads[1]).toEqual({ status: FOLLOW_UP_STATUS.WAITING, dueAt: DUE });
  });

  it("shows the snooze date as the due date", () => {
    const snoozed = "2026-12-09T18:00:00.000Z";
    const summary = summarizeFollowUps([row(1, FOLLOW_UP_STATUS.WAITING, snoozed)], { enabled: true });
    expect(summary.leads[1].dueAt).toBe(snoozed);
  });

  it("reports the switch off with nothing tracked", () => {
    expect(summarizeFollowUps([], { enabled: false })).toEqual({ enabled: false, actionable: 0, drafted: 0, waiting: 0, leads: {} });
  });

  it("names the anchor a lead carries on the follow-ups page", () => {
    expect(followUpLeadAnchor(42)).toBe("lead-42");
  });
});
