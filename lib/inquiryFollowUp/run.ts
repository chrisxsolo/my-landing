// ─────────────────────────────────────────────────────────────────────────────
// The follow-up worker: one pass over open website inquiries.
//
//   live     watches drafts already written (flags stale ones), and — only
//            while the switch is on — starts clocks, records skips and review
//            cases, and writes the drafts that are due.
//   preview  evaluates the same leads and returns what WOULD happen. Writes
//            nothing: no rows, no Gmail drafts, no model calls.
//
// A lead skipped because the client replied stays watched for a while: once
// Chris answers them, its clock restarts from that answer.
//
// Turning the switch on never backfills: a first reply sent before enabled_at
// is only ever drafted when Chris asks for that lead by hand
// (approveInquiryId).
// ─────────────────────────────────────────────────────────────────────────────

import { normalizeEmail } from "@/lib/inquiryReconcile";
import {
  classifyMessage, evaluateDraftedRow, evaluateFollowUp, findFirstReply, toMs,
  type FirstReplyRef, type FollowUpDecision,
} from "./evidence";
import { writeFollowUpDraft, type DraftWriterDeps } from "./draftWriter";
import { applyDecision, type Applied } from "./transitions";
import {
  CANDIDATE_WINDOW_MS, FOLLOW_UP_DELAY_MS, FOLLOW_UP_REASON, FOLLOW_UP_STATUS, MAX_DRAFTS_PER_RUN,
  type FollowUpInquiry, type FollowUpMessage, type FollowUpRow, type FollowUpSettings,
} from "./types";

/** How far back other inquiries from the same address are considered. */
const SIBLING_WINDOW_MS = 180 * 24 * 60 * 60 * 1000;
const CONCURRENCY = 4;
const OPEN_STATUSES = new Set(["new", "responded"]);
const ACTIVE_ROW_STATUSES = new Set<string>([FOLLOW_UP_STATUS.WAITING, FOLLOW_UP_STATUS.NEEDS_REVIEW]);

/** A row the worker still evaluates: undrafted, or waiting on Chris's answer to the client. */
function isOpenRow(row: FollowUpRow, nowMs: number): boolean {
  if (ACTIVE_ROW_STATUSES.has(row.status)) return true;
  const clientReplied = row.status === FOLLOW_UP_STATUS.SKIPPED && row.reason === FOLLOW_UP_REASON.CLIENT_REPLIED;
  return clientReplied && nowMs - (toMs(row.first_reply_at) ?? 0) <= CANDIDATE_WINDOW_MS;
}

export type RunDeps = DraftWriterDeps;
export type RunOptions = { mode: "live" | "preview"; approveInquiryId?: number };

export type PreviewItem = {
  inquiryId: number;
  name: string;
  email: string;
  firstReplyAt: string;
  dueAt: string;
  outcome: "would_draft" | "waiting" | "skipped" | "needs_review";
  reason: string | null;
  detail: string | null;
  /** First reply predates the switch: never drafted without a manual OK. */
  backfill: boolean;
};

export type RunSummary = {
  mode: RunOptions["mode"];
  enabled: boolean;
  checked: number;
  waiting: number;
  drafted: number;
  review: number;
  skipped: number;
  stale: number;
  failed: number;
  errors: string[];
  items: PreviewItem[];
};

type RunState = {
  deps: RunDeps;
  options: RunOptions;
  settings: FollowUpSettings;
  inquiries: FollowUpInquiry[];
  rows: Map<number, FollowUpRow>;
  nowMs: number;
  summary: RunSummary;
  due: { inquiry: FollowUpInquiry; row: FollowUpRow; first: FirstReplyRef }[];
};

const iso = (ms: number): string => new Date(ms).toISOString();
const present = <T>(value: T | null): value is T => value !== null;

/** Everything Gmail holds with the client, plus the first reply's thread. */
export async function gatherMessages(
  deps: RunDeps, inquiry: FollowUpInquiry, row: FollowUpRow | null,
): Promise<FollowUpMessage[]> {
  const classify = (meta: Parameters<typeof classifyMessage>[0]) =>
    classifyMessage(meta, inquiry.email, deps.account.addresses);
  const found = (await deps.gmail.listClientMessages(inquiry.email)).map(classify).filter(present);
  const threadId = row?.first_reply_thread_id ?? findFirstReply(inquiry, found)?.threadId;
  if (!threadId) return found;
  const thread = (await deps.gmail.threadMessages(threadId)).map(classify).filter(present);
  return [...new Map([...found, ...thread].map((m) => [m.id, m])).values()];
}

function siblingsOf(state: RunState, inquiry: FollowUpInquiry): FollowUpInquiry[] {
  const email = normalizeEmail(inquiry.email);
  return state.inquiries.filter((other) => other.id !== inquiry.id && normalizeEmail(other.email) === email);
}

async function decide(state: RunState, inquiry: FollowUpInquiry, row: FollowUpRow | null): Promise<FollowUpDecision> {
  const preview = state.options.mode === "preview";
  return evaluateFollowUp({
    inquiry,
    siblings: siblingsOf(state, inquiry),
    messages: await gatherMessages(state.deps, inquiry, row),
    row,
    // A preview shows every lead as if the switch were on, and marks backfill.
    enabledAtMs: preview ? 0 : toMs(state.settings.enabled_at),
    approved: state.options.approveInquiryId === inquiry.id,
    nowMs: state.deps.now(),
  });
}

function isBackfill(state: RunState, first: FirstReplyRef): boolean {
  const enabledAt = toMs(state.settings.enabled_at);
  return !state.settings.enabled || enabledAt === null || first.atMs < enabledAt;
}

function previewItem(state: RunState, inquiry: FollowUpInquiry, decision: FollowUpDecision): PreviewItem | null {
  if (decision.action === "none" || decision.action === "backfill") return null;
  const outcome = decision.action === "draft" ? "would_draft"
    : decision.action === "wait" ? "waiting"
    : decision.action === "skip" ? "skipped" : "needs_review";
  return {
    inquiryId: inquiry.id,
    name: inquiry.name,
    email: normalizeEmail(inquiry.email),
    firstReplyAt: iso(decision.firstReply.atMs),
    dueAt: iso(decision.firstReply.atMs + FOLLOW_UP_DELAY_MS),
    outcome,
    reason: "reason" in decision ? decision.reason : decision.action === "wait" && decision.snoozed ? FOLLOW_UP_REASON.SNOOZED : null,
    detail: "detail" in decision ? decision.detail : null,
    backfill: isBackfill(state, decision.firstReply),
  };
}

function count(summary: RunSummary, applied: Applied): void {
  if (applied.status === FOLLOW_UP_STATUS.WAITING) summary.waiting++;
  else if (applied.status === FOLLOW_UP_STATUS.NEEDS_REVIEW) summary.review++;
  else if (applied.status === FOLLOW_UP_STATUS.SKIPPED) summary.skipped++;
}

async function processTarget(state: RunState, inquiry: FollowUpInquiry): Promise<void> {
  const row = state.rows.get(inquiry.id) ?? null;
  if (row && !isOpenRow(row, state.nowMs)) {
    // Only reachable by asking for one lead by hand: it is already handled.
    state.summary.errors.push(`Inquiry ${inquiry.id} already has a follow-up (${row.status}).`);
    return;
  }
  state.summary.checked++;
  try {
    const decision = await decide(state, inquiry, row);
    if (state.options.mode === "preview") {
      const item = previewItem(state, inquiry, decision);
      if (item) state.summary.items.push(item);
      return;
    }
    const approved = state.options.approveInquiryId === inquiry.id;
    const applied = await applyDecision(state.deps.store, inquiry, row, decision, { nowMs: state.nowMs, approved });
    if (!applied) return;
    count(state.summary, applied);
    if (applied.dueRow && decision.action === "draft") {
      state.due.push({ inquiry, row: applied.dueRow, first: decision.firstReply });
    }
  } catch (error) {
    state.summary.failed++;
    state.summary.errors.push(`Inquiry ${inquiry.id}: ${error instanceof Error ? error.message : "check failed"}`);
    console.error(`[follow-up] check failed for inquiry ${inquiry.id}:`, error);
  }
}

/** Re-reads each draft already written and flags the ones that went stale. */
async function watchDrafted(state: RunState): Promise<void> {
  const { deps, summary } = state;
  const drafted = [...state.rows.values()].filter((row) => row.status === FOLLOW_UP_STATUS.DRAFTED && row.gmail_draft_id);
  for (const row of drafted) {
    try {
      const inquiry = await deps.store.getInquiry(row.inquiry_id);
      if (!inquiry) continue;
      const messages = await gatherMessages(deps, inquiry, row);
      const exists = await deps.gmail.draftExists(row.gmail_draft_id as string);
      const verdict = evaluateDraftedRow({ inquiry, messages, row, nowMs: deps.now() }, exists);
      if (verdict.state === "keep") continue;
      const stale = verdict.state === "stale";
      await deps.store.updateRow(row.id, {
        status: verdict.state,
        reason: stale ? verdict.reason : null,
        ...(stale ? { stale_at: iso(deps.now()) } : {}),
      });
      if (stale) summary.stale++;
    } catch (error) {
      summary.errors.push(`Draft check for inquiry ${row.inquiry_id}: ${error instanceof Error ? error.message : "failed"}`);
      console.error(`[follow-up] draft watch failed for inquiry ${row.inquiry_id}:`, error);
    }
  }
}

function pickTargets(state: RunState): FollowUpInquiry[] {
  const { options, settings, nowMs } = state;
  if (options.approveInquiryId) return state.inquiries.filter((i) => i.id === options.approveInquiryId);
  if (options.mode === "live" && !settings.enabled) return [];
  return state.inquiries.filter((inquiry) => {
    const row = state.rows.get(inquiry.id);
    if (row) return isOpenRow(row, nowMs);
    return OPEN_STATUSES.has(inquiry.status) && (toMs(inquiry.created_at) ?? 0) >= nowMs - CANDIDATE_WINDOW_MS;
  });
}

async function writeDueDrafts(state: RunState): Promise<void> {
  const { deps, summary } = state;
  for (const { inquiry, row, first } of state.due.slice(0, MAX_DRAFTS_PER_RUN)) {
    const recheck = async () => {
      const fresh = await deps.store.getInquiry(inquiry.id);
      return fresh ? decide(state, fresh, row) : ({ action: "none" } as const);
    };
    const outcome = await writeFollowUpDraft(deps, inquiry, row, first, recheck);
    if (outcome.result === "drafted") { summary.drafted++; summary.waiting--; }
    else if (outcome.result === "held_for_review") { summary.review++; summary.waiting--; }
    else if (outcome.result === "changed") {
      const applied = await applyDecision(deps.store, inquiry, row, outcome.decision, { nowMs: deps.now(), approved: false });
      if (applied) { summary.waiting--; count(summary, applied); }
    } else if (outcome.result === "scope_missing") {
      summary.errors.push("Gmail is connected without permission to create drafts. Reconnect Gmail from /admin/follow-ups.");
      return;
    } else if (outcome.result === "failed" || outcome.result === "retry_later") {
      summary.failed++;
      summary.errors.push(`Inquiry ${inquiry.id}: ${outcome.error}`);
    }
  }
}

export async function runFollowUps(deps: RunDeps, options: RunOptions): Promise<RunSummary> {
  const nowMs = deps.now();
  const [settings, inquiries, rows] = await Promise.all([
    deps.store.getSettings(),
    deps.store.listInquiries(iso(nowMs - SIBLING_WINDOW_MS)),
    deps.store.listRows(),
  ]);
  const state: RunState = {
    deps, options, settings, inquiries, nowMs,
    rows: new Map(rows.map((row) => [row.inquiry_id, row])),
    summary: {
      mode: options.mode, enabled: settings.enabled, checked: 0, waiting: 0, drafted: 0,
      review: 0, skipped: 0, stale: 0, failed: 0, errors: [], items: [],
    },
    due: [],
  };

  if (options.mode === "live" && !options.approveInquiryId) await watchDrafted(state);
  const targets = pickTargets(state);
  for (let i = 0; i < targets.length; i += CONCURRENCY) {
    await Promise.all(targets.slice(i, i + CONCURRENCY).map((inquiry) => processTarget(state, inquiry)));
  }
  if (options.mode === "live") {
    await writeDueDrafts(state);
    await deps.store.saveSettings({ last_run_at: iso(deps.now()), last_run_summary: { ...state.summary, items: [] } });
  }
  return state.summary;
}
