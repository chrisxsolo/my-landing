import Anthropic from "@anthropic-ai/sdk";
import { EMAIL_MODEL_RATES, type ModelRate } from "./modelPricing";
import { AI_PAUSED, reserveAi, settleAi } from "./siteBudget";

const BASE = "https://api.anthropic.com";
const HAIKU = "claude-haiku-4-5";
const LONG_HAIKU = "claude-haiku-5-5";
const OPUS = "claude-opus-4-7";
const rates: Record<string, ModelRate> = {
  ...EMAIL_MODEL_RATES,
  [OPUS]: { inputPerMTokUsd: 5, outputPerMTokUsd: 25, cacheWritePerMTokUsd: 6.25, cacheReadPerMTokUsd: 0.5 },
};
const normalize = (model: string) => model === HAIKU + "-20251001" ? HAIKU : model;
type Quote = { model: string; max: number; micros: number; hour: boolean };
type Fields = Record<string, unknown>;
const count = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

// https://platform.claude.com/docs/en/about-claude/pricing
// Reserve the entire model input window (including vision) and the full requested
// output. Token counting is only an estimate. Prices per MTok equal micros/token.
function quote(body: string): Quote | null {
  const request = JSON.parse(body);
  const model = normalize(request.model);
  const max = request.max_tokens;
  if (typeof model !== "string" || !Object.hasOwn(rates, model) || !count(max) || !max ||
    request.tools || request.mcp_servers || request.speed || request.inference_geo || request.service_tier) return null;
  const rate = rates[model];
  const window = model === HAIKU ? 200_000 : 1_000_000;
  const hour = /"ttl"\s*:\s*"1h"/.test(body);
  const cache = /"cache_control"\s*:/.test(body);
  const input = cache ? (hour ? 2 * rate.inputPerMTokUsd : rate.cacheWritePerMTokUsd) : rate.inputPerMTokUsd;
  const micros = Math.ceil((window * input + max * rate.outputPerMTokUsd) * (model === LONG_HAIKU ? 5 : 1));
  return { model, max, micros, hour };
}

function cost(q: Quote, result: Fields) {
  if (typeof result.model !== "string" || normalize(result.model) !== q.model) return null;
  const u = result.usage as Fields | undefined;
  if (!u || !count(u.input_tokens) || !count(u.output_tokens) || u.output_tokens > q.max) return null;
  const write = u.cache_creation_input_tokens ?? 0;
  const read = u.cache_read_input_tokens ?? 0;
  if (!count(write) || !count(read) || u.input_tokens + write + read === 0) return null;
  const rate = rates[q.model];
  const input = u.input_tokens + write + read;
  const multiplier = q.model === LONG_HAIKU && input > 100_000 ? 5 : 1;
  const cacheRate = q.hour ? 2 * rate.inputPerMTokUsd : rate.cacheWritePerMTokUsd;
  return Math.ceil(multiplier * (u.input_tokens * rate.inputPerMTokUsd + u.output_tokens * rate.outputPerMTokUsd
    + write * cacheRate + read * rate.cacheReadPerMTokUsd));
}

async function reconcile(id: string, q: Quote, result: Fields) {
  const micros = cost(q, result);
  if (micros && micros <= q.micros) await settleAi(id, micros);
  else console.error("[ai-budget] Incomplete or unexpected Claude usage, keeping reservation");
}

// Forward SSE bytes unchanged. Only a complete message has final cumulative usage.
function trackStream(response: Response, id: string, q: Quote) {
  const decoder = new TextDecoder();
  let partial = "";
  let start: Fields | undefined;
  let final: Fields | undefined;
  let complete = false;
  let invalid = false;
  function observe(line: string) {
    if (!line.startsWith("data:") || invalid) return;
    try {
      const event = JSON.parse(line.slice(5));
      if (event.type === "message_start") start = event.message;
      if (event.type === "message_delta" && event.usage) final = event.usage;
      if (event.type === "message_stop") complete = true;
      if (event.type === "error") invalid = true;
    } catch { invalid = true; }
  }
  const stream = response.body!.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(bytes, controller) {
      controller.enqueue(bytes);
      const lines = (partial + decoder.decode(bytes, { stream: true })).split("\n");
      partial = lines.pop() ?? "";
      lines.forEach(observe);
    },
    async flush() {
      observe(partial + decoder.decode());
      if (invalid || !complete || !start || !final || !count(final.output_tokens)) return;
      // Anthropic deltas are cumulative. Null means the initial count still applies.
      const updates = Object.fromEntries(Object.entries(final).filter(([, value]) => value != null));
      await reconcile(id, q, { model: start.model, usage: { ...start.usage as Fields, ...updates } });
    },
  }));
  return new Response(stream, { headers: response.headers, status: response.status });
}

function denied() {
  return Response.json({ type: "error", error: { type: "permission_error", message: AI_PAUSED } }, { status: 403 });
}

export const budgetedAnthropicFetch: typeof fetch = async (url, init) => {
  if (typeof init?.body !== "string" || init.method?.toUpperCase() !== "POST" ||
    String(url).split("?")[0] !== BASE + "/v1/messages") return denied();
  const q = quote(init.body);
  if (!q) return denied();
  const id = await reserveAi(q.micros);
  if (!id) return denied();
  const response = await fetch(url, { ...init, redirect: "error" });
  if (!response.ok) {
    if ([400, 401, 403, 404, 413, 429].includes(response.status)) await settleAi(id, 0);
    return response;
  }
  if (response.headers.get("content-type")?.includes("text/event-stream") && response.body) {
    return trackStream(response, id, q);
  }
  try {
    await reconcile(id, q, await response.clone().json());
  } catch {
    console.error("[ai-budget] Unreadable Claude response, keeping reservation");
  }
  return response;
};

export function budgetedAnthropic(options: { apiKey?: string; timeout?: number; maxRetries?: number } = {}) {
  return new Anthropic({ ...options, baseURL: BASE, authToken: null, logLevel: "off", fetchOptions: { redirect: "error" }, fetch: budgetedAnthropicFetch });
}
