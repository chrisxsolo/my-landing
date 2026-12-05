// ─────────────────────────────────────────────────────────────────────────────
// The follow-up queue reduced to what the CRM navigation shows: a count for
// the badge and one status per inquiry for the chip on its card. Pure, and
// read from the database only: no Gmail call, so it is cheap on every load.
// ─────────────────────────────────────────────────────────────────────────────

import { FOLLOW_UP_STATUS, type FollowUpRow, type FollowUpSettings, type FollowUpStatus } from "./types";

/** Statuses where Chris has something to do. */
const ACTIONABLE = new Set<FollowUpStatus>([
  FOLLOW_UP_STATUS.DRAFTED, FOLLOW_UP_STATUS.NEEDS_REVIEW, FOLLOW_UP_STATUS.FAILED, FOLLOW_UP_STATUS.STALE,
]);
/** Statuses worth a chip on the inquiry card. The other finished ones stay quiet. */
const SHOWN = new Set<FollowUpStatus>([...ACTIONABLE, FOLLOW_UP_STATUS.WAITING, FOLLOW_UP_STATUS.SENT]);

export type FollowUpLeadState = { status: FollowUpStatus; dueAt: string };

export type FollowUpSummary = {
  enabled: boolean;
  /** Drafts to send, cases to review, failures and stale drafts. */
  actionable: number;
  /** Drafts sitting in Gmail, ready to send. */
  drafted: number;
  /** Leads still inside their 48 hours. */
  waiting: number;
  /** Keyed by inquiry id. */
  leads: Record<number, FollowUpLeadState>;
};

export const EMPTY_FOLLOW_UP_SUMMARY: FollowUpSummary = {
  enabled: false, actionable: 0, drafted: 0, waiting: 0, leads: {},
};

export function summarizeFollowUps(
  rows: Pick<FollowUpRow, "inquiry_id" | "status" | "due_at" | "snoozed_until">[],
  settings: Pick<FollowUpSettings, "enabled">,
): FollowUpSummary {
  const shown = rows.filter((row) => SHOWN.has(row.status));
  return {
    enabled: settings.enabled,
    actionable: rows.filter((row) => ACTIONABLE.has(row.status)).length,
    drafted: rows.filter((row) => row.status === FOLLOW_UP_STATUS.DRAFTED).length,
    waiting: rows.filter((row) => row.status === FOLLOW_UP_STATUS.WAITING).length,
    leads: Object.fromEntries(shown.map((row) => [
      row.inquiry_id, { status: row.status, dueAt: row.snoozed_until ?? row.due_at },
    ])),
  };
}

/** The anchor a lead's card carries on /admin/follow-ups. */
export function followUpLeadAnchor(inquiryId: number): string {
  return `lead-${inquiryId}`;
}
