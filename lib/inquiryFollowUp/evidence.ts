// ─────────────────────────────────────────────────────────────────────────────
// Pure rules for the 48-hour follow-up. No I/O.
//
//   classifyMessage    Gmail metadata → what a message is to this conversation
//   findFirstReply     the first REAL reply in Gmail Sent, or why there is none
//   advanceReply       moves the clock to Chris's answer once the client has
//                      written back and he has replied to them
//   evaluateFollowUp   wait / draft / skip / hold for review, with the reason
//   evaluateDraftedRow whether a draft already written has gone stale
//
// Every rule errs toward NOT drafting: a missed follow-up costs nothing, a
// follow-up to someone who already answered costs a client.
// ─────────────────────────────────────────────────────────────────────────────

import { normalizeEmail } from "@/lib/inquiryReconcile";
import { inquiryCountsAsPaid } from "@/lib/clientSessions";
import { normalizeDateInMind } from "@/lib/ai/buildEmailContext";
import { INQUIRY_CONFIRMATION_SUBJECT } from "@/lib/contactEmail";
import {
  CREATION_SKEW_MS, FOLLOW_UP_DELAY_MS, FOLLOW_UP_REASON, TRACKING_WINDOW_MS,
  type FollowUpInquiry, type FollowUpMessage, type FollowUpReason, type FollowUpRow,
} from "./types";

/** A second email this soon after the first is part of the same reply. */
export const SAME_REPLY_WINDOW_MS = 60 * 60 * 1000;
const BUSINESS_TIME_ZONE = "America/Los_Angeles";

export type GmailMeta = {
  id: string;
  threadId?: string;
  internalDate?: string;
  labelIds?: string[];
  payload?: { headers?: { name: string; value: string }[] };
};

const header = (meta: GmailMeta, name: string): string =>
  meta.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? "";

function addresses(...values: string[]): string[] {
  return values
    .flatMap((value) => value.split(","))
    .map(normalizeEmail)
    .filter((address) => address.includes("@"));
}

const AUTO_REPLY_SUBJECT = /^\s*(?:automatic reply|auto[- ]?reply|autoreply|out of (?:the )?office|away from (?:my )?(?:email|office))/i;

function isAutoReply(meta: GmailMeta, subject: string): boolean {
  const autoSubmitted = header(meta, "auto-submitted").trim().toLowerCase();
  if (autoSubmitted && autoSubmitted !== "no") return true;
  if (header(meta, "x-autoreply") || header(meta, "x-autorespond")) return true;
  if (/auto[_-]?reply/i.test(header(meta, "precedence"))) return true;
  return AUTO_REPLY_SUBJECT.test(subject);
}

function isBounce(meta: GmailMeta, from: string): boolean {
  return /^(?:mailer-daemon|postmaster)@/.test(from) || !!header(meta, "x-failed-recipients");
}

/**
 * What one Gmail message is. Null for trash and spam, which are not
 * conversation state. An unsent draft is `draft`, never `sent`: Gmail lists
 * drafts as ordinary messages, and one must not start or stop the clock.
 */
export function classifyMessage(
  meta: GmailMeta, clientEmail: string, connectedEmails: string[],
): FollowUpMessage | null {
  const labels = meta.labelIds ?? [];
  if (labels.includes("TRASH") || labels.includes("SPAM")) return null;
  const atMs = meta.internalDate ? parseInt(meta.internalDate, 10) : NaN;
  if (!meta.threadId || Number.isNaN(atMs)) return null;

  const from = normalizeEmail(header(meta, "from"));
  const subject = header(meta, "subject");
  const mine = connectedEmails.map(normalizeEmail).includes(from);

  let kind: FollowUpMessage["kind"] = "other";
  if (labels.includes("DRAFT")) kind = "draft";
  else if (mine) kind = labels.includes("SENT") && subject.trim() !== INQUIRY_CONFIRMATION_SUBJECT ? "sent" : "other";
  else if (isBounce(meta, from)) kind = "bounce";
  else if (isAutoReply(meta, subject)) kind = "auto_reply";
  else if (from === normalizeEmail(clientEmail)) kind = "inbound";

  return {
    id: meta.id,
    threadId: meta.threadId,
    atMs,
    from,
    fromMe: mine,
    recipients: addresses(header(meta, "to"), header(meta, "cc")),
    subject,
    rfcMessageId: header(meta, "message-id") || null,
    kind,
  };
}

export function toMs(value: string | null | undefined): number | null {
  if (!value) return null;
  let ms = Date.parse(value);
  if (Number.isNaN(ms)) ms = Date.parse(value.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00"));
  return Number.isNaN(ms) ? null : ms;
}

/**
 * The first real reply: the earliest message in Gmail Sent, from the connected
 * account, addressed to the client, after the inquiry arrived. The website's
 * form acknowledgment, an unsent draft and the form submission never qualify.
 */
export function findFirstReply(inquiry: FollowUpInquiry, messages: FollowUpMessage[]): FollowUpMessage | null {
  const client = normalizeEmail(inquiry.email);
  const createdMs = toMs(inquiry.created_at) ?? 0;
  return messages
    .filter((m) => m.kind === "sent" && m.recipients.includes(client) && m.atMs >= createdMs - CREATION_SKEW_MS)
    .sort((a, b) => a.atMs - b.atMs)[0] ?? null;
}

function todayInBusinessZone(nowMs: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIME_ZONE }).format(new Date(nowMs));
}

/** True when the date the client asked for is already behind us. */
function requestedDatePassed(inquiry: FollowUpInquiry, nowMs: number): boolean {
  const today = todayInBusinessZone(nowMs);
  if (inquiry.session_date && inquiry.session_date.slice(0, 10) < today) return true;
  const iso = normalizeDateInMind(inquiry.date_in_mind);
  if (!iso) return false;
  // A year-less "Nov 26" parses into a long-gone year; that is a parse
  // artefact, not a date that passed.
  const createdYear = Number(todayInBusinessZone(toMs(inquiry.created_at) ?? nowMs).slice(0, 4));
  if (Number(iso.slice(0, 4)) < createdYear) return false;
  return iso < today;
}

/**
 * The reason the CRM record alone rules a follow-up out, or null.
 * `session_date` is NOT booking evidence: it is filled from the date the
 * client asked for, long before anyone books. It only dates the request.
 */
export function crmBlock(inquiry: FollowUpInquiry, nowMs: number): FollowUpReason | null {
  if (inquiry.status === "archived" || inquiry.status === "not_interested") return FOLLOW_UP_REASON.CLOSED;
  if (inquiry.status === "manual") return FOLLOW_UP_REASON.NOT_WEBSITE_INQUIRY;
  if (inquiry.booking_confirmed === true || inquiryCountsAsPaid(inquiry)) return FOLLOW_UP_REASON.BOOKED;
  if (inquiry.invoice_sent_at || inquiry.contract_sent_at || inquiry.confirmation_sent_at || inquiry.gallery_delivered_at) {
    return FOLLOW_UP_REASON.BOOKING_IN_PROGRESS;
  }
  if (requestedDatePassed(inquiry, nowMs)) return FOLLOW_UP_REASON.DATE_PASSED;
  return null;
}

export type FirstReplyRef = { id: string; threadId: string; atMs: number; rfcMessageId: string | null; subject: string };

export type FollowUpDecision =
  | { action: "none" }
  | { action: "backfill"; firstReply: FirstReplyRef }
  | { action: "wait"; firstReply: FirstReplyRef; dueAtMs: number; snoozed: boolean }
  | { action: "draft"; firstReply: FirstReplyRef }
  | { action: "skip"; firstReply: FirstReplyRef; reason: FollowUpReason }
  | { action: "review"; firstReply: FirstReplyRef; reason: FollowUpReason; detail: string };

export type Sibling = Pick<FollowUpInquiry,
  "id" | "created_at" | "status" | "booking_confirmed" | "payment_status" | "deposit_paid_at"
  | "session_date" | "invoice_sent_at" | "contract_sent_at">;

export type EvaluationInput = {
  inquiry: FollowUpInquiry;
  /** Other inquiries from the same address. */
  siblings: Sibling[];
  /** Everything Gmail holds with the client, plus the first reply's whole thread. */
  messages: FollowUpMessage[];
  row: FollowUpRow | null;
  /** Null while the switch has never been turned on. */
  enabledAtMs: number | null;
  /** Chris asked for this lead by hand; the same as a stored approval. */
  approved?: boolean;
  nowMs: number;
};

/** Something from the client's side, later than the given instant. */
function clientSpokeAfter(m: FollowUpMessage, threadId: string, afterMs: number): boolean {
  return m.atMs > afterMs && (m.kind === "inbound" || (m.kind === "other" && m.threadId === threadId && !m.fromMe));
}

/**
 * The reply the 48 hours run from. That is the first reply until the client
 * writes back; once Chris has answered them, it is that answer, so a
 * conversation that goes quiet after a back-and-forth is followed up too.
 * While the client's message is still unanswered the reply stays where it
 * was, and the caller reads that as "the client replied".
 */
export function advanceReply(inquiry: FollowUpInquiry, messages: FollowUpMessage[], start: FirstReplyRef): FirstReplyRef {
  const client = normalizeEmail(inquiry.email);
  const lastInbound = messages
    .filter((m) => clientSpokeAfter(m, start.threadId, start.atMs))
    .sort((a, b) => b.atMs - a.atMs)[0];
  if (!lastInbound) return start;
  const answer = messages
    .filter((m) => m.kind === "sent" && m.atMs > lastInbound.atMs
      && (m.threadId === start.threadId || m.threadId === lastInbound.threadId || m.recipients.includes(client)))
    .sort((a, b) => a.atMs - b.atMs)[0];
  if (!answer) return start;
  return { id: answer.id, threadId: answer.threadId, atMs: answer.atMs, rfcMessageId: answer.rfcMessageId, subject: answer.subject };
}

function pinnedFirstReply(input: EvaluationInput): FirstReplyRef | null {
  const { row, messages, inquiry } = input;
  if (!row) return findFirstReply(inquiry, messages);
  const live = messages.find((m) => m.id === row.first_reply_message_id);
  return {
    id: row.first_reply_message_id,
    threadId: row.first_reply_thread_id,
    atMs: toMs(row.first_reply_at) ?? 0,
    rfcMessageId: live?.rfcMessageId ?? null,
    subject: live?.subject ?? "",
  };
}

/** What happened after the first reply, most decisive first. */
function afterReplyBlock(input: EvaluationInput, first: FirstReplyRef): FollowUpReason | null {
  const client = normalizeEmail(input.inquiry.email);
  const later = input.messages.filter((m) => m.id !== first.id && m.atMs > first.atMs);
  const inThread = (m: FollowUpMessage) => m.threadId === first.threadId;

  if (later.some((m) => m.kind === "bounce" && inThread(m))) return FOLLOW_UP_REASON.BOUNCED;
  if (later.some((m) => clientSpokeAfter(m, first.threadId, first.atMs))) return FOLLOW_UP_REASON.CLIENT_REPLIED;
  const followedUp = later.some((m) =>
    m.kind === "sent" && m.atMs > first.atMs + SAME_REPLY_WINDOW_MS && (inThread(m) || m.recipients.includes(client)));
  if (followedUp) return FOLLOW_UP_REASON.ALREADY_FOLLOWED_UP;
  return null;
}

function ambiguity(input: EvaluationInput, first: FirstReplyRef): string | null {
  const createdMs = toMs(input.inquiry.created_at) ?? 0;
  const older = input.siblings.filter((s) => (toMs(s.created_at) ?? 0) < createdMs);
  const activeJob = older.find((s) =>
    s.status !== "archived" && s.status !== "not_interested"
    && (s.booking_confirmed === true || inquiryCountsAsPaid(s) || s.invoice_sent_at || s.contract_sent_at));
  if (activeJob) {
    return `This client also has an earlier booking in progress (inquiry ${activeJob.id}), so the first email after this inquiry may belong to that job.`;
  }
  const predates = input.messages.some((m) => m.threadId === first.threadId && m.atMs < createdMs - CREATION_SKEW_MS);
  if (predates) return "The first email after this inquiry sits in a conversation that started before the inquiry.";
  return null;
}

const isApproved = (input: EvaluationInput): boolean => input.approved === true || !!input.row?.approved_at;

function reviewCase(input: EvaluationInput, first: FirstReplyRef): { reason: FollowUpReason; detail: string } | null {
  const ownDraft = input.row?.gmail_draft_message_id ?? null;
  const strayDraft = input.messages.some((m) => m.kind === "draft" && m.threadId === first.threadId && m.id !== ownDraft);
  if (strayDraft) {
    return { reason: FOLLOW_UP_REASON.EXISTING_DRAFT, detail: "There is already a draft in this thread, so nothing was written over it." };
  }
  if (isApproved(input)) return null;
  const doubt = ambiguity(input, first);
  if (doubt) return { reason: FOLLOW_UP_REASON.AMBIGUOUS_MATCH, detail: doubt };
  const autoReply = input.messages.some((m) => m.kind === "auto_reply" && m.atMs > first.atMs);
  if (autoReply) {
    return { reason: FOLLOW_UP_REASON.AUTO_REPLY, detail: "An automatic reply came back after your email. Check whether they are away before following up." };
  }
  return null;
}

/** The decision for one inquiry that has no draft yet. */
export function evaluateFollowUp(input: EvaluationInput): FollowUpDecision {
  const { inquiry, row, nowMs } = input;
  const pinned = pinnedFirstReply(input);
  const blocked = crmBlock(inquiry, nowMs);
  if (!pinned) return { action: "none" };
  const first = advanceReply(inquiry, input.messages, pinned);
  // A lead that is already closed and was never tracked needs no row at all.
  if (blocked) return row ? { action: "skip", firstReply: first, reason: blocked } : { action: "none" };

  const createdMs = toMs(inquiry.created_at) ?? 0;
  if (input.siblings.some((s) => (toMs(s.created_at) ?? 0) > createdMs)) {
    return { action: "skip", firstReply: first, reason: FOLLOW_UP_REASON.NEWER_INQUIRY };
  }
  const after = afterReplyBlock(input, first);
  if (after) return { action: "skip", firstReply: first, reason: after };

  const approved = isApproved(input);
  if (!approved && (input.enabledAtMs === null || first.atMs < input.enabledAtMs)) {
    return { action: "backfill", firstReply: first };
  }
  if (!approved && nowMs - first.atMs > TRACKING_WINDOW_MS) {
    return { action: "skip", firstReply: first, reason: FOLLOW_UP_REASON.EXPIRED };
  }
  const review = reviewCase(input, first);
  if (review) return { action: "review", firstReply: first, ...review };

  const snoozedUntil = toMs(row?.snoozed_until);
  if (snoozedUntil !== null && snoozedUntil > nowMs) {
    return { action: "wait", firstReply: first, dueAtMs: snoozedUntil, snoozed: true };
  }
  const dueAtMs = first.atMs + FOLLOW_UP_DELAY_MS;
  if (nowMs < dueAtMs) return { action: "wait", firstReply: first, dueAtMs, snoozed: false };
  return { action: "draft", firstReply: first };
}

export type DraftedVerdict =
  | { state: "keep" }
  | { state: "stale"; reason: FollowUpReason }
  | { state: "sent" }
  | { state: "discarded" };

/**
 * A draft this system wrote, re-read later. If the client has since replied,
 * or the lead closed, it is flagged stale so it is not sent by accident.
 */
export function evaluateDraftedRow(
  input: Omit<EvaluationInput, "enabledAtMs" | "siblings">, draftExists: boolean,
): DraftedVerdict {
  const { row, inquiry, messages, nowMs } = input;
  if (!row) return { state: "keep" };
  const draftedMs = toMs(row.drafted_at) ?? 0;
  if (!draftExists) {
    const sent = messages.some((m) => m.kind === "sent" && m.threadId === row.first_reply_thread_id && m.atMs >= draftedMs);
    return { state: sent ? "sent" : "discarded" };
  }
  const first = pinnedFirstReply({ ...input, siblings: [], enabledAtMs: null });
  const blocked = crmBlock(inquiry, nowMs) ?? (first ? afterReplyBlock({ ...input, siblings: [], enabledAtMs: null }, first) : null);
  return blocked ? { state: "stale", reason: blocked } : { state: "keep" };
}
