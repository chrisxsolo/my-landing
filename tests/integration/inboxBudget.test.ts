import { beforeAll, expect, it } from "vitest";
import { EMAIL_MODEL_RATES } from "@/lib/ai/modelPricing";
import { anon, resetDb, service as db } from "./helpers";
import { inboxFixture } from "./inboxFixture";

beforeAll(() => resetDb());
const rates = { p_rates: EMAIL_MODEL_RATES };
const model = "claude-sonnet-5-5";

it("counts manual spend, serializes competing reservations and settles once", async () => {
  const { jobId } = await inboxFixture();
  const job = await db.from("inbox_jobs").select("*").eq("id", jobId).single().throwOnError();
  const { jobId: secondId } = await inboxFixture("2");
  const second = await db.from("inbox_jobs").select("*").eq("id", secondId).single().throwOnError();
  expect((await anon.rpc("inbox_month_spend", rates)).error).toBeTruthy();
  expect((await anon.from("inbox_reservations").select("*")).error).toBeTruthy();
  await db.from("ai_email_usage").insert({ operation: "refine", model, input_tokens: 450000 }).throwOnError();
  const calls = [job.data, second.data].map(row => ({
    ...rates, p_model: model, p_limit: 1, p_amount: 0.06, p_mailbox: row.mailbox,
    p_job: row.id, p_lease: row.lease, p_message: row.message_id, p_thread: row.thread_id,
  }));
  const reserve = (params: typeof calls[number]) => db.rpc("inbox_reserve", params).throwOnError();
  expect((await reserve({ ...calls[0], p_message: "wrong" })).data).toBe(false);
  const results = await Promise.all(calls.map(reserve));
  expect(results.filter(r => r.data)).toHaveLength(1);
  expect((await db.rpc("inbox_month_spend", rates)).data).toBeCloseTo(0.96);
  const winner = calls[results.findIndex(r => r.data)];
  const settle = () => db.rpc("inbox_settle", {
    p_job: winner.p_job, p_cost: 0.002,
    p_usage: { model, input_tokens: 1000, output_tokens: 0, cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0, duration_ms: 1 },
  }).throwOnError();
  expect((await settle()).data).toBe(true);
  expect((await settle()).data).toBe(false);
  expect((await reserve(winner)).data).toBe(false);
  expect((await db.rpc("inbox_month_spend", rates)).data).toBeCloseTo(0.902);
  await db.from("ai_email_usage").insert({ operation: "generate", model: "unpriced" }).throwOnError();
  expect((await db.rpc("inbox_month_spend", rates)).data).toBeNull();
  expect((await reserve(calls[results.findIndex(r => !r.data)])).data).toBe(false);
});
