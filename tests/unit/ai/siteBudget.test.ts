import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { currentMonthLabel, currentMonthInstant } from "@/lib/ai/aiUsage";
import { createEmailModelCaller } from "@/lib/ai/emailModel";
import { createAnthropicCaller } from "@/lib/contentEngine/aiClient";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabaseServer", () => ({ createSupabaseServerClient: () => ({ rpc }) }));
const provider = vi.fn();
const id = "10000000-1111-4111-8111-111111111111";
const model = "claude-sonnet-5-5";
const usage = { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 4, cache_read_input_tokens: 50 };
const answer = { model, usage, content: [{ type: "text", text: "done" }], stop_reason: "end_turn" };
const call = () => createEmailModelCaller("fixture", { model, effort: "low", unpricedModel: false })({
  system: { stable: "private fixture", volatile: "" }, userPrompt: "private question",
});
beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: true }).mockResolvedValueOnce({ data: id });
  vi.stubGlobal("fetch", provider.mockReset().mockImplementation(async () => Response.json(answer)));
});
afterEach(() => { vi.unstubAllGlobals(); });

it.each([
  ["2027-01-01T07:59:59Z", "2026-12", "2026-12-01T08:00:00.000Z"],
  ["2027-01-01T08:00:00Z", "2027-01", "2027-01-01T08:00:00.000Z"],
  ["2026-07-01T06:59:59Z", "2026-06", "2026-06-01T07:00:00.000Z"],
  ["2026-07-01T07:00:00Z", "2026-07", "2026-07-01T07:00:00.000Z"],
  ["2026-11-28T10:00:00Z", "2026-11", "2026-11-01T07:00:00.000Z"],
])("uses Pacific midnight at %s", (date, month, instant) => {
  expect(currentMonthLabel(new Date(date))).toBe(month);
  expect(currentMonthInstant(new Date(date))).toBe(instant);
});

it("reserves before dispatch and settles cache tokens without sending client data to accounting", async () => {
  expect((await call()).text).toBe("done");
  expect(rpc.mock.calls[0][0]).toBe("reserve_site_ai");
  expect(rpc.mock.calls[0][1].p_micros).toBeGreaterThanOrEqual(2514000);
  expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(provider.mock.invocationCallOrder[0]);
  expect(rpc).toHaveBeenLastCalledWith("settle_site_ai", { p_id: id, p_micros: 415 });
  expect(JSON.stringify(rpc.mock.calls)).not.toContain("private");
});
it.each([{ data: null }, { data: true }, { data: id, error: {} }])("denies missing or failed authorizations", async result => {
  rpc.mockReset().mockResolvedValue(result);
  await expect(call()).rejects.toThrow(/budget/i);
  expect(provider).not.toHaveBeenCalled();
});
it("blocks unpriced models on the content engine", async () => {
  await expect(createAnthropicCaller("fixture")({ model: "future", system: "test", messages: [], maxTokens: 30 }))
    .rejects.toThrow(/budget/i);
  expect(provider).not.toHaveBeenCalled();
});
it("retains the full reservation when a successful response omits usage", async () => {
  provider.mockResolvedValueOnce(Response.json({ ...answer, usage: { input_tokens: 1 } }));
  await call();
  expect(rpc).toHaveBeenCalledTimes(1);
});
it("bills each automatic SDK attempt independently after a lost response", async () => {
  provider.mockRejectedValueOnce(new Error("network"));
  rpc.mockResolvedValue({ data: null });
  await expect(call()).rejects.toThrow(/budget/i);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(rpc.mock.calls.map(([name]) => name)).toEqual(["reserve_site_ai", "reserve_site_ai"]);
});
it("keeps direct provider construction behind the budget transport", () => {
  const direct = ["app", "lib"].flatMap(root => readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter(path => /\.tsx?$/.test(path)).map(path => root + "/" + path))
    .filter(path => /new Anthropic\(|from "@ai-sdk\/anthropic"|api\.(openai|anthropic)\.com/.test(readFileSync(path, "utf8")));
  expect(direct.sort()).toEqual(["app/api/admin/chat/route.ts", "app/api/transcribe/route.ts", "lib/ai/budgetedAnthropic.ts"]);
  expect(readFileSync("app/api/admin/chat/route.ts", "utf8")).toContain("fetch: budgetedAnthropicFetch");
});

it.each([true, false])("settles only complete streams, preserving split events (complete=%s)", async complete => {
  const { budgetedAnthropicFetch } = await import("@/lib/ai/budgetedAnthropic");
  const events = [
    { type: "message_start", message: { model, usage: { ...usage, output_tokens: 1 } } },
    { type: "message_delta", usage: { input_tokens: null, output_tokens: 20, cache_creation_input_tokens: null } },
    ...(complete ? [{ type: "message_stop" }] : []),
  ].map(event => "data: " + JSON.stringify(event) + "\r\n\r\n").join("");
  const stream = new ReadableStream({
    start(controller) {
      for (const part of [events.slice(0, 37), events.slice(37)]) controller.enqueue(new TextEncoder().encode(part));
      controller.close();
    },
  });
  provider.mockResolvedValueOnce(new Response(stream, { headers: { "Content-Type": "text/event-stream" } }));
  const response = await budgetedAnthropicFetch("https://api.anthropic.com/v1/messages", {
    method: "POST", body: JSON.stringify({ model, max_tokens: 100, stream: true }),
  });
  expect(await response.text()).toBe(events);
  expect(rpc).toHaveBeenCalledTimes(complete ? 2 : 1);
  if (complete) expect(rpc).toHaveBeenLastCalledWith("settle_site_ai", { p_id: id, p_micros: 415 });
});

it("protects the Vercel SDK chat transport and rejects unpriced service options", async () => {
  const { createAnthropic } = await import("@ai-sdk/anthropic");
  const { budgetedAnthropicFetch } = await import("@/lib/ai/budgetedAnthropic");
  const chat = createAnthropic({ apiKey: "fixture", fetch: budgetedAnthropicFetch });
  rpc.mockReset().mockResolvedValue({ data: null });
  await expect(chat("claude-opus-4-7").doStream({
    prompt: [{ role: "user", content: [{ type: "text", text: "test" }] }], maxOutputTokens: 64000,
    providerOptions: { anthropic: { thinking: { type: "adaptive" } } },
  })).rejects.toThrow(/budget/i);
  expect(rpc).toHaveBeenCalledWith("reserve_site_ai", { p_micros: 6600000 });
  expect(provider).not.toHaveBeenCalled();
});
