// ─────────────────────────────────────────────────────────────────────────────
// What Chris can do from /admin/follow-ups: the on/off switch and the per-lead
// actions. Kept out of the route so the rules are unit tested.
//
// None of these touch Gmail. A draft that already exists is Chris's to send
// or delete in Gmail; the worker notices either on its next pass.
// ─────────────────────────────────────────────────────────────────────────────

import type { FollowUpStore } from "./store";
import { FOLLOW_UP_REASON, FOLLOW_UP_STATUS, type FollowUpRow } from "./types";

export const ROW_ACTIONS = ["dismiss", "snooze", "approve"] as const;
export type RowAction = (typeof ROW_ACTIONS)[number];

export const MAX_SNOOZE_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
/** A lead can be let go or retried only before a draft exists. */
const UNDRAFTED = new Set<string>([FOLLOW_UP_STATUS.WAITING, FOLLOW_UP_STATUS.NEEDS_REVIEW, FOLLOW_UP_STATUS.FAILED]);

export type ActionResult = { ok: true } | { ok: false; error: string };

const iso = (ms: number): string => new Date(ms).toISOString();

/** Turning the switch ON stamps enabled_at, so nothing older is ever drafted. */
export async function setFollowUpsEnabled(
  store: FollowUpStore, enabled: boolean, nowMs: number, canDraft: boolean,
): Promise<ActionResult> {
  if (enabled && !canDraft) {
    return { ok: false, error: "Gmail is connected without permission to create drafts. Reconnect Gmail first." };
  }
  await store.saveSettings(enabled ? { enabled: true, enabled_at: iso(nowMs) } : { enabled: false });
  return { ok: true };
}

export async function applyRowAction(
  store: FollowUpStore, row: FollowUpRow, action: RowAction, nowMs: number, days = 3,
): Promise<ActionResult> {
  if (!UNDRAFTED.has(row.status)) {
    return { ok: false, error: "This follow-up already has a draft or is finished. Handle the draft in Gmail." };
  }
  if (action === "dismiss") {
    await store.updateRow(row.id, { status: FOLLOW_UP_STATUS.DISMISSED, reason: FOLLOW_UP_REASON.OPTED_OUT, detail: null });
    return { ok: true };
  }
  if (action === "snooze") {
    if (!Number.isInteger(days) || days < 1 || days > MAX_SNOOZE_DAYS) {
      return { ok: false, error: `Snooze must be 1 to ${MAX_SNOOZE_DAYS} days.` };
    }
    if (row.status !== FOLLOW_UP_STATUS.WAITING) return { ok: false, error: "Only a waiting follow-up can be snoozed." };
    await store.updateRow(row.id, { snoozed_until: iso(nowMs + days * DAY_MS), reason: FOLLOW_UP_REASON.SNOOZED });
    return { ok: true };
  }
  // approve: clear a review case or a failure and let the next pass draft it.
  await store.updateRow(row.id, {
    status: FOLLOW_UP_STATUS.WAITING, approved_at: iso(nowMs), attempts: 0, reason: null, detail: null, draft_body: null,
  });
  return { ok: true };
}
