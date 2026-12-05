// ─────────────────────────────────────────────────────────────────────────────
// Turns a decision into the inquiry's single follow-up row.
//
// A row is only ever created once a first reply is verified, and only one can
// exist per inquiry: insertRow() returns null when another run got there
// first, and this run then does nothing. When the client writes back and
// Chris answers, the same row moves its clock to that answer.
// ─────────────────────────────────────────────────────────────────────────────

import { normalizeEmail } from "@/lib/inquiryReconcile";
import type { FirstReplyRef, FollowUpDecision } from "./evidence";
import type { FollowUpStore, NewFollowUpRow } from "./store";
import {
  FOLLOW_UP_DELAY_MS, FOLLOW_UP_REASON, FOLLOW_UP_STATUS, idempotencyKey,
  type FollowUpInquiry, type FollowUpRow, type FollowUpStatus,
} from "./types";

export type Applied = {
  status: FollowUpStatus;
  /** Set when the row is waiting and its 48 hours are up. */
  dueRow: FollowUpRow | null;
};

type Fields = { status: FollowUpStatus; reason: string | null; detail: string | null };

const iso = (ms: number): string => new Date(ms).toISOString();

function fieldsFor(decision: Exclude<FollowUpDecision, { action: "none" | "backfill" }>): Fields {
  if (decision.action === "skip") return { status: FOLLOW_UP_STATUS.SKIPPED, reason: decision.reason, detail: null };
  if (decision.action === "review") {
    return { status: FOLLOW_UP_STATUS.NEEDS_REVIEW, reason: decision.reason, detail: decision.detail };
  }
  const snoozed = decision.action === "wait" && decision.snoozed;
  return { status: FOLLOW_UP_STATUS.WAITING, reason: snoozed ? FOLLOW_UP_REASON.SNOOZED : null, detail: null };
}

/** The columns that say which of Chris's replies the clock runs from. */
function replyFields(inquiryId: number, reply: FirstReplyRef) {
  return {
    idempotency_key: idempotencyKey(inquiryId, reply.id),
    first_reply_message_id: reply.id,
    first_reply_thread_id: reply.threadId,
    first_reply_at: iso(reply.atMs),
    due_at: iso(reply.atMs + FOLLOW_UP_DELAY_MS),
  };
}

/**
 * Copy that failed its checks stays held until Chris acts on it. Without this
 * every tick would regenerate it and bill another model call.
 */
function heldCopy(row: FollowUpRow | null, fields: Fields): boolean {
  return row?.status === FOLLOW_UP_STATUS.NEEDS_REVIEW
    && row.reason === FOLLOW_UP_REASON.COPY_FAILED_CHECKS
    && fields.status === FOLLOW_UP_STATUS.WAITING;
}

export async function applyDecision(
  store: FollowUpStore,
  inquiry: FollowUpInquiry,
  row: FollowUpRow | null,
  decision: FollowUpDecision,
  context: { nowMs: number; approved: boolean },
): Promise<Applied | null> {
  if (decision.action === "none" || decision.action === "backfill") return null;
  const fields = fieldsFor(decision);
  if (heldCopy(row, fields)) return { status: FOLLOW_UP_STATUS.NEEDS_REVIEW, dueRow: null };
  const approvedAt = context.approved ? iso(context.nowMs) : null;

  let current: FollowUpRow | null = row;
  if (!current) {
    const fresh: NewFollowUpRow = {
      inquiry_id: inquiry.id,
      ...replyFields(inquiry.id, decision.firstReply),
      recipient: normalizeEmail(inquiry.email),
      approved_at: approvedAt,
      ...fields,
    };
    current = await store.insertRow(fresh);
    if (!current) return null;
  } else {
    const moved = decision.firstReply.id !== current.first_reply_message_id;
    const changed = moved || current.status !== fields.status || current.reason !== fields.reason || current.detail !== fields.detail;
    const patch = {
      ...fields,
      ...(moved ? replyFields(inquiry.id, decision.firstReply) : {}),
      ...(approvedAt && !current.approved_at ? { approved_at: approvedAt } : {}),
    };
    if (changed || "approved_at" in patch) {
      await store.updateRow(current.id, { ...patch, last_checked_at: iso(context.nowMs) });
      current = { ...current, ...patch };
    }
  }
  return { status: fields.status, dueRow: decision.action === "draft" ? current : null };
}
