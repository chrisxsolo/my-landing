import { randomUUID } from "node:crypto";
import { beforeAll, expect, it, vi, afterAll } from "vitest";
import { anon, resetDb, service as db } from "./helpers";
import { inboxFixture } from "./inboxFixture";
import { STUDIO, TODAY } from "./contractFixtures";
import { STARTER_TEMPLATE_BODY } from "@/lib/contracts/starterTemplate";
import { automaticPreflight } from "@/lib/bookingApprovals/store";
import { addCalendarDays } from "@/lib/invoices/deadlinePresets";
import { assess } from "@/lib/bookingApprovals/evidence";
import { bookingDecision } from "@/lib/crmOrchestration/policy";
import { documentRoles } from "@/lib/crmOrchestration/documents";

const mailbox = "studio@example.org";
const claim = () => db.rpc("crm_claim", { p_mailbox: mailbox, p_lease: randomUUID() }).throwOnError();
const control = (patch: object) => db.rpc("crm_control", { p_action: { mailbox,...patch } }).throwOnError();
beforeAll(async () => {
  resetDb();
  expect((await db.from("crm_controls").select("paused").single().throwOnError()).data.paused).toBe(true);
  await control({action:"pause",paused:false});
  await db.from("contract_templates").insert({ name: "Synthetic", body: STARTER_TEMPLATE_BODY, service_keys: [], countersign_required: true }).throwOnError();
  await db.from("contract_settings").update(STUDIO).eq("id", 1).throwOnError();
  await db.from("invoice_settings").update({ zelle_recipient: mailbox, accepted_methods: ["zelle"] }).eq("id", 1).throwOnError();
  for (const key of ["BOOKING_APPROVALS", "BOOKING_AUTO_PREPARE", "BOOKING_GALLERIES"]) vi.stubEnv(key, "true");
  vi.stubEnv("BOOKING_SHADOW","false");
});
afterAll(() => vi.unstubAllEnvs());

async function fixture(suffix: string, mode = "prepare") {
  const { jobId, lease } = await inboxFixture(suffix);
  const { data: person } = await db.from("inquiries").insert({ name: "Taylor", email: "taylor" + suffix + "@example.org",
    message: "Synthetic", gmail_thread_ids: ["abc" + suffix] }).select("*").single().throwOnError();
  const args = { p_job: jobId, p_lease: lease, p_inquiry: person.id, p_expected: person, p_patch: {},
    p_refs: ["gmail:aa", "gmail:def" + suffix], p_mode: mode };
  expect((await db.rpc("crm_handoff", args).throwOnError()).data).toBe(true);
  return { person, args };
}
const finish = (job: {id: string;lease: string}, result: object) =>
  db.rpc("crm_finish", { p_id: job.id, p_lease: job.lease, p_result: result });
const row = async (id: string) => (await db.from("crm_jobs").select("*").eq("id", id).single().throwOnError()).data;
it("rejects public access and serializes duplicate handoff and two claimers into one private bundle", async () => {
  const { person, args } = await fixture("");
  for (const table of ["crm_jobs","crm_events","crm_controls"]) expect((await anon.from(table).select("*")).error).toBeTruthy();
  expect((await anon.rpc("crm_handoff",args)).error).toBeTruthy();
  await db.rpc("crm_handoff", args).throwOnError();
  const jobs = (await Promise.all([claim(),claim()])).flatMap(r => r.data);
  expect(jobs).toHaveLength(1);
  const date = addCalendarDays(TODAY, 100);
  const assessment = assess([`60-minute graduation session at SJSU on ${date} at 3:30 pm PT. Total $500.`, "That works!"].map((body,i) => ({
    id: i ? "def" : "aa", threadId: "abc", at: TODAY + "T10:0" + i + ":00Z", direction: i ? "client" : "photographer", body, truncated: false,
  })));
  const source = { ...assessment, account: mailbox, email: person.email, hash: "a".repeat(64), cursor: "12345" };
  const payload = documentRoles(await automaticPreflight({ db, today: TODAY }, person, null, source), person);
  const result = { state: "succeeded", reason: "prepared", decision: bookingDecision(source), payload, source };
  const invalid = { ...payload, total: payload.total + 1 };
  expect((await finish(jobs[0], { ...result, payload: invalid })).error).toBeTruthy();
  expect((await db.from("invoices").select("id")).data).toHaveLength(0);
  await finish(jobs[0],result).throwOnError();
  expect((await finish(jobs[0],result)).data).toBe(false);
  expect((await control({action:"label",id:jobs[0].id,correct:true})).data).toBe(true);
  expect((await db.rpc("crm_summary",{p_mailbox:mailbox}).throwOnError()).data).toMatchObject({prepared:1,correct:1,labeled:1});
  expect((await db.from("booking_approvals").select("state,total,revision")).data).toEqual([{ state:"ready",total:50000,revision:2 }]);
  expect((await db.from("client_galleries").select("privacy,status,expires_at")).data).toEqual([{ privacy:"client_only",status:"draft",expires_at:null }]);
  for (const table of ["invoice_emails","contract_emails","payments"]) expect((await db.from(table).select("*")).data).toHaveLength(0);
});
it("fences expired and paused leases, retains the audit trail and permits scoped shadow replay", async () => {
  await fixture("1","shadow");
  const first = (await claim()).data[0];
  await db.from("crm_jobs").update({ lease_until: new Date(0).toISOString() }).eq("id",first.id).throwOnError();
  const second = (await claim()).data[0];
  expect(second.lease).not.toBe(first.lease);
  const result = { state:"succeeded",reason:"shadow" };
  expect((await finish(first,result)).data).toBe(false);
  await control({action:"pause",paused:true});
  expect((await finish(second,result)).data).toBe(false);
  expect(await row(second.id)).toMatchObject({state:"cancelled"});
  await control({action:"pause",paused:false});
  expect((await control({action:"shadow",id:second.id,mailbox:"other@example.org"})).data).toBe(false);
  await control({action:"shadow",id:second.id});
  await finish((await claim()).data[0],result).throwOnError();
  expect((await db.from("booking_approvals").select("id")).data).toHaveLength(1);
  expect((await db.from("crm_events").select("id").eq("job_id",second.id)).data?.length).toBeGreaterThan(2);
});
it("leaves a concurrent owner revision intact and bounds poison jobs", async () => {
  const {person} = await fixture("2");
  const first = (await claim()).data[0];
  await db.from("booking_approvals").insert({inquiry_id:person.id,recipient:person.email,problem:"Owner edit"}).throwOnError();
  await finish(first,{state:"needs_review",reason:"changed"}).throwOnError();
  expect(await row(first.id)).toMatchObject({state:"stale"});
  await fixture("3");
  const next = (await claim()).data[0];
  await db.from("crm_jobs").update({attempts:4}).eq("id",next.id).throwOnError();
  await finish(next,{state:"retry_wait",reason:"temporary"}).throwOnError();
  expect(await row(next.id)).toMatchObject({state:"failed",attempts:4});
  await control({action:"retry",id:next.id});
  expect(await row(next.id)).toMatchObject({state:"queued",attempts:0});
});

it("atomically reserves once, keeps uncertain usage on hold, and permits only accounting after pause", async () => {
  await fixture("4","review");
  const pending = (await db.from("crm_jobs").select("id").eq("reason","manual_retry").maybeSingle()).data;
  if (pending) await db.from("crm_jobs").update({state:"cancelled"}).eq("id",pending.id).throwOnError();
  const next = (await claim()).data[0];
  const args = { p_id:next.id,p_lease:next.lease,p_model:"fixture",p_amount:0.02,p_limit:0.03 };
  const reserve = () => db.rpc("crm_reserve",args).throwOnError();
  expect((await db.rpc("crm_reserve",{...args,p_limit:0.01})).data).toBe(false);
  const reserved = await Promise.all([reserve(),reserve()]);
  expect(reserved.filter(r=>r.data)).toHaveLength(1);
  await control({ action:"pause",paused:true });
  const settle = () => db.rpc("crm_settle",{p_id:next.id,p_cost:0.01,p_usage:{ input_tokens:20,output_tokens:10,duration_ms:14 }}).throwOnError();
  expect((await settle()).data).toBe(true);
  expect((await settle()).data).toBe(false);
  expect(await row(next.id)).toMatchObject({state:"cancelled",cost:0.01});
});

it("retains all linked drafts when a cancellation needs owner review",async()=>{
  await control({ action:"pause",paused:false });
  const {data:person} = await db.from("inquiries").select("*").eq("email","taylor@example.org").single().throwOnError();
  const links = async () => (await db.from("booking_approvals").select("invoice_id,contract_id,gallery_id,facts")
    .eq("inquiry_id",person.id).single().throwOnError()).data;
  const prior = await links();
  const {jobId,lease}=await inboxFixture("5");
  await db.from("inbox_jobs").update({thread_id:"abc"}).eq("id",jobId).throwOnError();
  const refs = ["gmail:aa","gmail:def","gmail:def5"];
  await db.rpc("crm_handoff",{p_job:jobId,p_lease:lease,p_inquiry:person.id,p_expected:person,p_patch:{},p_refs:refs,p_mode:"prepare"}).throwOnError();
  const job = (await claim()).data[0];
  const source = {account:mailbox,email:person.email,cursor:"12346",hash:"b".repeat(64),status:"cancelled" as const,
    evidence:[{id:"def5",threadId:"abc",direction:"client",at:TODAY+"T10:15:00Z",excerpt:"Please cancel."}]};
  const result = {state:"needs_review",reason:"changed",source,decision:bookingDecision(source)};
  expect((await finish(job,result).throwOnError()).data).toBe(true);
  expect(await links()).toEqual(prior);
  expect((await db.from("booking_approvals").select("state,revision").eq("inquiry_id",person.id).single()).data)
    .toEqual({state:"review",revision:3});
  for (const table of ["invoices","contracts","client_galleries"])
    expect((await db.from(table).select("status").throwOnError()).data).toEqual([{status:"draft"}]);
});
