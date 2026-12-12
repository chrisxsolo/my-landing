import { AI_PAUSED } from "@/lib/ai/siteBudget";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { DEFAULT_MONTHLY_BUDGET_USD, DEFAULT_WARNING_PERCENT, estimateRecordCostUsd, resolveBudgetConfig } from "@/lib/ai/aiUsage";
import { EMAIL_MODEL_RATES } from "@/lib/ai/modelPricing";
import {
  EMAIL_MAX_TOKENS, createEmailModelCaller, resolveEmailModelConfig,
  type EmailCallRequest, type EmailCallResult, type EmailModelCaller,
} from "@/lib/ai/emailModel";
import type { Context } from "./types";

const rates = { p_rates: EMAIL_MODEL_RATES };
const ACCOUNTING = "Check AI budget and usage records";
const UNAVAILABLE = "Automatic AI is paused";
const CHARGED = "Check AI usage before retrying";
const PAYMENT_LIMIT = "Budget, unresolved cost or prior generation";
export class DraftHold extends Error {}

function limits() {
  const { monthlyBudgetUsd, warningPercent } = resolveBudgetConfig();
  const raw = process.env.AI_EMAIL_MONTHLY_BUDGET_USD;
  if (raw !== undefined && (!Number.isFinite(Number(raw)) || Number(raw) <= 0)) return { budget: 0, warning: 0 };
  const budget = Math.min(monthlyBudgetUsd, DEFAULT_MONTHLY_BUDGET_USD);
  return { budget, warning: budget * Math.min(warningPercent, DEFAULT_WARNING_PERCENT) / 100 };
}

export async function budgetStatus() {
  const { data, error } = await createSupabaseServerClient().rpc("inbox_month_spend", rates);
  const spend = !error && Number.isFinite(data) && data >= 0 ? Number(data) : null;
  return { ...limits(), spend };
}

export function aiApproved() {
  return process.env.INBOX_ASSISTANT_AI_APPROVED === "true" && !!process.env.ANTHROPIC_API_KEY;
}

// A deliberately high estimate: one input token per UTF-8 byte, with room
// for framing, at the most expensive input tier, plus the full output cap.
export function reservation(req: EmailCallRequest, model: string) {
  const rate = EMAIL_MODEL_RATES[model];
  const bytes = Buffer.byteLength(JSON.stringify(req), "utf8") + 1024;
  if (!Object.hasOwn(EMAIL_MODEL_RATES, model) || bytes > 90_000) throw new DraftHold(ACCOUNTING);
  const inputRate = Math.max(rate.inputPerMTokUsd, rate.cacheWritePerMTokUsd, rate.cacheReadPerMTokUsd);
  const cost = bytes * inputRate + EMAIL_MAX_TOKENS * rate.outputPerMTokUsd;
  if (!Number.isFinite(cost) || cost <= 0) throw new DraftHold(ACCOUNTING);
  return Math.ceil(cost) / 1e6;
}

async function reserve(ctx: Context, model: string, amount: number) {
  const { data, error } = await createSupabaseServerClient().rpc("inbox_reserve", {
    ...rates, p_job: ctx.jobId, p_lease: ctx.lease, p_mailbox: ctx.mailbox,
    p_message: ctx.messageId, p_thread: ctx.threadId,
    p_model: model, p_amount: amount, p_limit: limits().budget,
  });
  if (error) throw new DraftHold(ACCOUNTING);
  if (data !== true) throw new DraftHold(PAYMENT_LIMIT);
}

async function settle(ctx: Context, response: EmailCallResult, model: string) {
  const { usage, durationMs } = response;
  if (response.model !== model || !Object.values(usage).every(n => Number.isSafeInteger(n) && n >= 0)) {
    throw new DraftHold(ACCOUNTING);
  }
  const record = { ...usage, model, duration_ms: durationMs };
  const cost = estimateRecordCostUsd(record);
  if (!Number.isFinite(cost) || cost <= 0) throw new DraftHold(ACCOUNTING);
  const { data, error } = await createSupabaseServerClient().rpc("inbox_settle", {
    p_job: ctx.jobId, p_cost: cost, p_usage: record,
  });
  if (error || data !== true) throw new DraftHold(ACCOUNTING);
}

async function release(ctx: Context) {
  const { error, data } = await createSupabaseServerClient().rpc("inbox_release_unused", {
    p_job: ctx.jobId, p_lease: ctx.lease,
  });
  if (error || data !== true) throw new DraftHold(ACCOUNTING);
}

export function budgetedCall(ctx: Context, check: () => Promise<void>): EmailModelCaller {
  return async request => {
    const config = resolveEmailModelConfig();
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key || !aiApproved() || ctx.mode !== "live" || config.unpricedModel || !limits().budget) throw new DraftHold(UNAVAILABLE);
    const amount = reservation(request, config.model);
    await reserve(ctx, config.model, amount);
    try {
      await check();
      if (!aiApproved()) throw new DraftHold(UNAVAILABLE);
    } catch (error) {
      await release(ctx);
      throw error;
    }
    let result: EmailCallResult;
    try {
      // SDK retries would be invisible to the reservation ledger.
      result = await createEmailModelCaller(key, config, "automatic")(request);
    } catch (error) {
      if (error instanceof Error && "status" in error && error.status === 403 && error.message.includes(AI_PAUSED)) {
        await release(ctx);
        throw new DraftHold(AI_PAUSED);
      }
      if (error instanceof Error && "status" in error && error.status === 429) {
        await release(ctx);
        throw new Error("Model rate limited");
      }
      throw new DraftHold(CHARGED);
    }
    await settle(ctx, result, config.model);
    if (result.stopReason !== "end_turn") throw new DraftHold("Incomplete model reply");
    return result;
  };
}
