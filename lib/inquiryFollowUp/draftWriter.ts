// ─────────────────────────────────────────────────────────────────────────────
// Writes ONE Gmail draft for a follow-up that is due.
//
// Order matters:
//   1. claim the row (a second run finds it taken and does nothing)
//   2. fetch the Gmail footer; without it no draft is written
//   3. read Chris's first reply and write the copy
//   4. hold the copy for review if it fails its checks
//   5. RE-CHECK Gmail and the inquiry — a reply that arrived while the copy
//      was being written must win the race
//   6. create the draft in the first reply's own thread
//
// The body carries no sign-off and the footer is appended exactly once, by
// buildRawMessage. Nothing here sends.
// ─────────────────────────────────────────────────────────────────────────────

import { buildRawMessage } from "@/lib/gmailMime";
import type { FirstReplyRef, FollowUpDecision } from "./evidence";
import { GmailDraftScopeMissing, type GmailFollowUpClient } from "./gmailClient";
import type { FollowUpStore } from "./store";
import {
  CLAIM_LEASE_MS, FOLLOW_UP_REASON, FOLLOW_UP_STATUS, MAX_ATTEMPTS,
  type FollowUpInquiry, type FollowUpRow,
} from "./types";

export type CopyResult = { draft: string; issues: string[] };

export type DraftWriterDeps = {
  store: FollowUpStore;
  gmail: GmailFollowUpClient;
  account: { email: string; addresses: string[] };
  /** The Gmail footer, or null when it cannot be read. */
  signature(): Promise<{ html: string; text: string } | null>;
  writeCopy(inquiry: FollowUpInquiry, firstReplyText: string): Promise<CopyResult>;
  now(): number;
  newToken(): string;
};

export type DraftOutcome =
  | { result: "drafted" }
  | { result: "busy" }
  | { result: "held_for_review" }
  | { result: "retry_later"; error: string }
  | { result: "failed"; error: string }
  | { result: "scope_missing" }
  /** The re-check no longer says "draft"; the caller applies what it says. */
  | { result: "changed"; decision: FollowUpDecision };

const RELEASE = { claim_token: null, claimed_at: null };
const NO_FOOTER = "The Gmail footer could not be read (is a signature set in Gmail?), so no draft was written.";
const iso = (ms: number): string => new Date(ms).toISOString();

export function replySubject(subject: string): string {
  const clean = subject.trim();
  return /^re:/i.test(clean) ? clean : `Re: ${clean}`;
}

async function failAttempt(deps: DraftWriterDeps, row: FollowUpRow, error: string): Promise<DraftOutcome> {
  const attempts = row.attempts + 1;
  const exhausted = attempts >= MAX_ATTEMPTS;
  await deps.store.updateRow(row.id, {
    ...RELEASE, attempts, detail: error.slice(0, 500),
    ...(exhausted ? { status: FOLLOW_UP_STATUS.FAILED } : {}),
  });
  return exhausted ? { result: "failed", error } : { result: "retry_later", error };
}

async function holdCopyForReview(deps: DraftWriterDeps, row: FollowUpRow, copy: CopyResult): Promise<DraftOutcome> {
  await deps.store.updateRow(row.id, {
    ...RELEASE,
    status: FOLLOW_UP_STATUS.NEEDS_REVIEW,
    reason: FOLLOW_UP_REASON.COPY_FAILED_CHECKS,
    detail: copy.issues.join("; ").slice(0, 1000),
    draft_body: copy.draft,
  });
  return { result: "held_for_review" };
}

async function createDraft(
  deps: DraftWriterDeps, row: FollowUpRow, first: FirstReplyRef, body: string,
  signature: { html: string; text: string },
): Promise<DraftOutcome> {
  const raw = buildRawMessage({
    from: deps.account.email,
    to: row.recipient,
    subject: replySubject(first.subject),
    body,
    threadId: first.threadId,
    inReplyTo: first.rfcMessageId,
    signature,
  });
  const created = await deps.gmail.createDraft(raw, first.threadId);
  await deps.store.updateRow(row.id, {
    ...RELEASE,
    status: FOLLOW_UP_STATUS.DRAFTED,
    reason: null,
    detail: null,
    gmail_draft_id: created.draftId,
    gmail_draft_message_id: created.messageId,
    draft_body: body,
    drafted_at: iso(deps.now()),
  });
  return { result: "drafted" };
}

export async function writeFollowUpDraft(
  deps: DraftWriterDeps,
  inquiry: FollowUpInquiry,
  row: FollowUpRow,
  first: FirstReplyRef,
  /** Fresh Gmail + inquiry read, evaluated again. */
  recheck: () => Promise<FollowUpDecision>,
): Promise<DraftOutcome> {
  const nowMs = deps.now();
  const claimed = await deps.store.claimRow(row.id, deps.newToken(), iso(nowMs), iso(nowMs - CLAIM_LEASE_MS));
  if (!claimed) return { result: "busy" };
  try {
    if (!first.subject) return await failAttempt(deps, row, "Your first reply could not be re-read from Gmail.");
    // Before the model call, so a missing footer costs nothing and can simply
    // be retried on the next pass.
    const signature = await deps.signature();
    if (!signature) {
      await deps.store.updateRow(row.id, RELEASE);
      return { result: "retry_later", error: NO_FOOTER };
    }
    const copy = await deps.writeCopy(inquiry, await deps.gmail.messageText(first.id));
    if (copy.issues.length) return await holdCopyForReview(deps, row, copy);

    const decision = await recheck();
    if (decision.action !== "draft") {
      await deps.store.updateRow(row.id, RELEASE);
      return { result: "changed", decision };
    }
    return await createDraft(deps, row, first, copy.draft, signature);
  } catch (error) {
    if (error instanceof GmailDraftScopeMissing) {
      await deps.store.updateRow(row.id, RELEASE);
      return { result: "scope_missing" };
    }
    console.error(`[follow-up] draft failed for inquiry ${inquiry.id}:`, error);
    return failAttempt(deps, row, error instanceof Error ? error.message : "Draft failed");
  }
}
