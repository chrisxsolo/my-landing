import { z } from "zod";
import { dateForDisplay, dayStart } from "@/lib/pacific";
import { configuration } from "@/lib/inboxAssistant/auth";
import { gmailId } from "@/lib/inboxAssistant/history";
import { current } from "@/lib/inboxAssistant/admin";
import { budgetStatus, aiApproved } from "@/lib/inboxAssistant/draftBudget";
import { resolveEmailModelConfig } from "@/lib/ai/emailModel";
import { currentMonthLabel } from "@/lib/ai/aiUsage";
import { db } from "@/lib/inboxAssistant/store";
import { TABLE, type Facts } from "@/lib/bookingApprovals/model";
import { extractionLimit } from "./extraction";
import { handoffMode, type Decision, type Mode } from "./policy";
import { CONTROLS, EVENTS, JOBS } from "./store";

const states = ["queued","running","succeeded","needs_review","retry_wait","failed","stale","cancelled"] as const;
const workers = ["booking","invoice","contract","gallery"] as const;
export const filters = z.strictObject({
  state: z.enum(states).optional(), role: z.enum([...workers,"orchestrator","email"]).optional(),
  inquiry: z.coerce.number().int().positive().optional(), origin: z.enum(["inbox","shadow"]).optional(),
  from: z.iso.date().optional(), to: z.iso.date().optional(), page: z.coerce.number().int().min(0).max(10000).default(0),
}).refine(q => !q.from || !q.to || q.from <= q.to);
export const actions = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("pause"), paused: z.boolean() }),
  z.strictObject({ action: z.literal("role"), role: z.enum(workers), enabled: z.boolean() }),
  z.strictObject({ action: z.enum(["retry","shadow"]), id: z.uuid() }),
  z.strictObject({ action: z.literal("label"), id: z.uuid(), correct: z.boolean() }),
]);
export type Action = z.infer<typeof actions>;
type Filter = z.infer<typeof filters>;
type Control = { paused: boolean; disabled: string[]; heartbeat: string | null; last_success: string | null };
type Time = string | null;
type Health = {
  enabled: boolean; configured: boolean; live: boolean; paused: boolean; sync: Time;
  heartbeat: Time; success: Time; failed: number; issue: boolean;
};
export function health(info: Health) {
  if (!info.enabled) return "Off";
  if (!info.configured) return "Not configured";
  if (!info.live || info.paused) return "Paused";
  if (!info.heartbeat) return "Unknown";
  const fresh = (v: Time) => v && Date.parse(v) > Date.now() - 30 * 60000;
  return info.issue || info.failed || ![info.sync,info.heartbeat,info.success].every(fresh) ? "Degraded" : "Healthy";
}

type Snapshot = {
  revision: number; invoice_id: string|null; contract_id: string|null; gallery_id: string|null;
  source: { hash: string; candidate?: Partial<Facts> } | null; facts: Partial<Facts> | null;
};
function terms(f?: Partial<Facts> | null) {
  return f ? { date:f.date, time:f.time, location:f.location, packageKey:f.packageKey } : null;
}
export function publicBooking(b: Snapshot, hash: string|null) {
  return { revision:b.revision, invoice:b.invoice_id, contract:b.contract_id, gallery:b.gallery_id,
    saved:terms(b.facts), extracted:b.source?.hash === hash ? terms(b.source?.candidate) : null };
}

type Job = {
  id: string; inquiry_id: number | null; expected_revision: number; state: typeof states[number]; reason: string | null;
  attempts: number; correct: boolean|null; created_at: string; started_at: Time; finished_at: Time; mode: Mode; origin: "inbox" | "shadow";
  version: number; model:string|null; prompt_version:number|null; cost:number|null; usage:{input_tokens:number;output_tokens:number;duration_ms:number}|null;
  decision: Decision | null; source_hash: string|null; inbox_jobs: { thread_id:string; state:string; uncertain:boolean; cost:number|null };
};
type Stats = { pending:number; review:number; failed:number; unknown:number; recent:number; evaluated:number; prepared:number;
  labeled:number; correct:number; flagged:number; stale:number; decisions:Record<string,number>|null; reasons:Record<string,number>|null;
  extractCalls:number; extractHeld:number; extractSpend:number; replies:number; median:number|null; p95:number|null; unchanged:number; recentFailed:number };
type Event = { job_id:string; event:string; at:string; reason:string|null; attempt:number };
type Artifacts = { inquiry_id:number; state:string; invoice:string|null; agreement:string|null; gallery:string|null; paid:number };
const PAGE = 15;
export const runDay = (date: string, offset = 0) => dayStart(dateForDisplay(date), offset).toISOString();
async function runs(q: Filter, mailbox: string) {
  const client = db();
  let query = client.from(JOBS).select("id,inquiry_id,expected_revision,state,reason,attempts,correct,created_at,started_at,finished_at,mode,origin,version,model,prompt_version,cost,usage,decision,source_hash,inbox_jobs!inner(thread_id,state,uncertain,cost)", { count:"exact" })
    .eq("inbox_jobs.mailbox", mailbox);
  if (q.inquiry) query = query.eq("inquiry_id", q.inquiry);
  if (q.state) query = query.eq("state", q.state);
  if (q.origin) query = query.eq("origin", q.origin);
  if (q.role === "booking") query = query.not("decision","is",null);
  if (q.role === "email") query = query.not("inbox_jobs.cost","is",null);
  if (q.role && workers.slice(1).some(role => role === q.role)) query = query.eq("reason","prepared");
  if (q.from) query = query.gte("created_at",runDay(q.from));
  if (q.to) query = query.lt("created_at",runDay(q.to,1));
  const { data, count } = await query.order("created_at",{ ascending:false }).order("id").range(q.page*PAGE,(q.page+1)*PAGE-1)
    .returns<Job[]>().throwOnError();
  if (!data.length) return { rows:[], count:count ?? 0 };
  const ids = data.flatMap(row => row.inquiry_id ? [row.inquiry_id] : []);
  const [events, approvals, artifacts] = await Promise.all([
    client.from(EVENTS).select("job_id,event,at,reason,attempt").in("job_id",data.map(r=>r.id)).order("at",{ascending:false}).limit(300).returns<Event[]>().throwOnError(),
    client.from(TABLE).select("inquiry_id,revision,invoice_id,contract_id,gallery_id,source,facts").in("inquiry_id",ids.length ? ids : [-1])
      .returns<(Snapshot & {inquiry_id:number})[]>().throwOnError(),
    client.from("booking_approval_queue").select("inquiry_id,state,invoice,agreement,gallery,paid").in("inquiry_id",ids.length ? ids : [-1]).returns<Artifacts[]>().throwOnError(),
  ]);
  const rows = data.map(({ source_hash, inbox_jobs:{thread_id,...inbox}, ...job }) => {
    const approval = approvals.data.find(a => a.inquiry_id === job.inquiry_id);
    const thread = gmailId(thread_id) ? "https://mail.google.com/mail/#all/" + thread_id : null;
    return { ...job, inbox_jobs:inbox, thread, timeline:events.data.filter(e=>e.job_id === job.id).reverse(),
      booking:approval ? publicBooking(approval,source_hash) : null, artifacts:artifacts.data.find(a=>a.inquiry_id === job.inquiry_id) };
  });
  return { rows, count:count ?? 0 };
}

export async function operations(q: Filter) {
  const client = db();
  const mode = handoffMode();
  const [{ mailbox, a }, limits] = await Promise.all([current(), budgetStatus()]);
  const config = configuration();
  const configured = !!mailbox && config?.mailbox === mailbox;
  const model = resolveEmailModelConfig();
  const email = { ...limits, month:currentMonthLabel(), model:model.unpricedModel ? "Unpriced" : model.model, effort:model.effort,
    extractionDaily:extractionLimit(), approved:aiApproved(), mode:a?.mode ?? "off", sync:a?.last_sync ?? null };
  const settings = await client.from(CONTROLS).select("paused,disabled,heartbeat,last_success").single<Control>();
  if (settings.error) {
    if (["PGRST205","42P01"].includes(settings.error.code)) return { mode, email, health:"Not installed", queue:null };
    throw settings.error;
  }
  const control = settings.data;
  const [summary, list] = mailbox ? await Promise.all([
    client.rpc("crm_summary",{ p_mailbox:mailbox }).throwOnError(), runs(q,mailbox),
  ]) : [null,null];
  const stats = summary?.data as Stats | undefined;
  const status = health({ enabled:mode !== "off", configured, live:email.mode === "live", sync:email.sync,
    paused:control.paused || control.disabled.includes("booking"), failed:(stats?.failed ?? 0)+(stats?.unknown ?? 0),
    heartbeat:control.heartbeat, success:control.last_success, issue:!!stats?.extractHeld || !!a?.issue || !(Date.parse(a?.watch_expires ?? "")>Date.now()) });
  return { mode, email, health:status, queue:{ control, stats, ...list, pageSize:PAGE, active:mode !== "off" && configured && email.mode === "live" } };
}
export type Operations = Awaited<ReturnType<typeof operations>>;
export type Run = NonNullable<NonNullable<Operations["queue"]>["rows"]>[number];
