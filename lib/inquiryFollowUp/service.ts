// ─────────────────────────────────────────────────────────────────────────────
// Wires the follow-up worker to the real world: the connected Gmail account,
// the service-role database client and the existing AI drafting stack
// (writing rules, approved examples, budget, usage ledger).
// ─────────────────────────────────────────────────────────────────────────────

import { randomUUID } from "node:crypto";
import { getValidTokens } from "@/lib/gmailTokens";
import { fetchGmailSignature } from "@/lib/gmailSignature";
import { getConnectedAccountEmails } from "@/lib/inquiryReconcileGmail";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { fetchExamplePool, fetchMonthToDateSpendUsd, fetchWritingRules, recordUsage } from "@/lib/ai/aiEmailStore";
import { evaluateBudget, resolveBudgetConfig } from "@/lib/ai/aiUsage";
import { classifyModelError, createEmailModelCaller, resolveEmailModelConfig } from "@/lib/ai/emailModel";
import { draftFollowUp } from "@/lib/ai/followUpDraft";
import { resolvePlaybookKey } from "@/lib/ai/sessionClassifier";
import { createGmailFollowUpClient } from "./gmailClient";
import { createFollowUpStore } from "./store";
import type { CopyResult } from "./draftWriter";
import type { RunDeps } from "./run";
import type { FollowUpInquiry } from "./types";

const FALLBACK_FIRST_NAME = "there";

export class GmailNotConnected extends Error {}

function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] || FALLBACK_FIRST_NAME;
}

/** One model call, inside the same budget and usage ledger as every draft. */
async function writeCopy(inquiry: FollowUpInquiry, firstReplyText: string): Promise<CopyResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not configured.");
  const budget = evaluateBudget(await fetchMonthToDateSpendUsd(), resolveBudgetConfig());
  if (budget.blocked) throw new Error(budget.message ?? "The monthly AI budget is used up.");

  const config = resolveEmailModelConfig();
  const [rules, examplePool] = await Promise.all([fetchWritingRules(), fetchExamplePool()]);
  try {
    const result = await draftFollowUp({
      firstName: firstNameOf(inquiry.name),
      playbookKey: resolvePlaybookKey(inquiry.session_type, inquiry.message),
      inquiryMessage: inquiry.message ?? "",
      firstReplyText,
      rules,
      examplePool,
    }, createEmailModelCaller(apiKey, config));
    await recordUsage(result.usage);
    return { draft: result.draft, issues: result.issues };
  } catch (error) {
    await recordUsage({
      operation: "follow_up", model: config.model, input_tokens: 0, output_tokens: 0,
      cache_creation_input_tokens: 0, cache_read_input_tokens: 0, duration_ms: 0,
      success: false, error_kind: classifyModelError(error),
    });
    throw error;
  }
}

/** Real dependencies for runFollowUps. Throws GmailNotConnected without tokens. */
export async function createRunDeps(): Promise<RunDeps> {
  const tokens = await getValidTokens();
  if (!tokens) throw new GmailNotConnected("Gmail is not connected.");
  const auth = `Bearer ${tokens.access_token}`;
  return {
    store: createFollowUpStore(createSupabaseAdminClient()),
    gmail: createGmailFollowUpClient(tokens.access_token),
    account: { email: tokens.email, addresses: await getConnectedAccountEmails(auth, tokens.email) },
    signature: () => fetchGmailSignature(tokens.access_token),
    writeCopy,
    now: () => Date.now(),
    newToken: () => randomUUID(),
  };
}
