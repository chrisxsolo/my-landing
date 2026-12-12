import { beforeAll, expect, it } from "vitest";
import { anon, resetDb, service } from "./helpers";
import { inboxFixture } from "./inboxFixture";

beforeAll(() => resetDb());

it("applies one live snapshot, blocks a stale writer and suppresses waiting or drafted follow-ups without deleting Gmail work", async () => {
  const { jobId, lease } = await inboxFixture();
  const email = "synthetic@example.org";
  const { data: expected, error } = await service.from("inquiries")
    .insert({ name: "Synthetic", email, message: "Any afternoon", gmail_thread_ids: ["abc"] })
    .select("*").single();
  if (error) throw error;
  const { error: insert } = await service.from("inquiry_follow_ups").insert({
    inquiry_id: expected.id, idempotency_key: "synthetic", first_reply_at: "2027-06-02T19:00:00Z",
    first_reply_message_id: "abc", first_reply_thread_id: "abc", recipient: email, due_at: "2027-06-04T19:00:00Z",
  });
  if (insert) throw insert;
  const patch = { needs_reply: true, last_inbound_at: "2027-06-03T22:00:00Z", session_date: "2027-06-12",
    preferred_time: "4:00–4:30 PM", location: "Garden Gate" };
  const rpc = "inbox_apply_evidence";
  const args = { p_job: jobId, p_lease: lease, p_inquiry: expected.id, p_expected: expected,
    p_patch: patch, p_refs: ["gmail:def"] };
  expect((await anon.rpc(rpc, args)).error).toBeTruthy();
  expect((await service.rpc(rpc, { ...args, p_patch: { booking_confirmed: true } })).error).toBeTruthy();
  const stale = "00000000-0000-0000-0000-000000000001";
  for (const source of ["signed", "invoice_email", "contract_email"]) {
    expect(await service.rpc(rpc, { ...args, p_refs: ["gmail:def", source + ":" + stale] }))
      .toMatchObject({ data: false, error: null });
  }
  expect(await service.rpc(rpc, args)).toMatchObject({ data: true, error: null });
  const follow = () => service.from("inquiry_follow_ups").select("*").eq("inquiry_id", expected.id).single();
  expect((await follow()).data).toMatchObject({ status: "skipped", reason: "client_replied" });
  expect(await service.rpc(rpc, args)).toMatchObject({ data: false, error: null });
  const current = await service.from("inquiries").select("*").eq("id", expected.id).single();
  expect(current.data).toMatchObject({ location: patch.location, preferred_time: patch.preferred_time,
    deposit_paid_at: expected.deposit_paid_at, booking_confirmed: expected.booking_confirmed });
  await service.from("inquiry_follow_ups").update({ status: "drafted", gmail_draft_id: "preserved" }).eq("inquiry_id", expected.id);
  expect((await follow()).data).toMatchObject({ status: "stale", gmail_draft_id: "preserved" });
  expect(await service.rpc(rpc, { ...args, p_expected: current.data, p_patch: {} })).toMatchObject({ data: true, error: null });
  expect((await follow()).data).toMatchObject({ status: "stale", gmail_draft_id: "preserved", stale_at: expect.any(String) });
});
it("restricts bulk delivery dates to service role",async()=>{
  const {data}=await service.from("inquiries").select("id").single().throwOnError();
  const args={ids:[data.id]};
  expect((await anon.rpc("inbox_delivery_dates",args)).error).toBeTruthy();
  expect((await service.rpc("inbox_delivery_dates",args)).data).toEqual([]);
});
