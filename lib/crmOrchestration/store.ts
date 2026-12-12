import { randomUUID } from "node:crypto";
import { automaticPreflight, lookup, PERSON } from "@/lib/bookingApprovals/store";
import { todayInClientSessionTimeZone } from "@/lib/clientSessions";
import { connect } from "@/lib/inboxAssistant/connection";
import { blocked, db, jobs } from "@/lib/inboxAssistant/store";
import { evaluate, type Work, type Outcome } from "./booking";
import { extractOnce } from "./extraction";
import { aiApproved, budgetStatus } from "@/lib/inboxAssistant/draftBudget";
import { documentRoles } from "./documents";
import { handoffMode, permittedMode, type Mode } from "./policy";
import { runQueue, type Claim, type Queue } from "./worker";

export const JOBS = "crm_jobs", CONTROLS = "crm_controls", EVENTS = "crm_events";
type Client = ReturnType<typeof db>;
type Active = Claim & { expected_revision: number; mode: Mode; inquiry_id: number; inbox_id: string };

async function load(client: Client, mailbox: string, claim: Claim): Promise<Work | null> {
  const { data: job } = await client.from(JOBS).select("mode,expected_revision,inquiry_id,inbox_id").eq("id", claim.id)
    .eq("lease", claim.lease).gt("lease_until", new Date().toISOString()).maybeSingle<Active>().throwOnError();
  if (!job?.inquiry_id || permittedMode(job.mode) === "off") return null;
  const [event, owner, current, controls] = await Promise.all([
    client.from(jobs).select("thread_id,message_id,evidence").eq("id", job.inbox_id).eq("mailbox", mailbox)
      .eq("inquiry_id", job.inquiry_id).eq("uncertain", false).eq("recovery", false).maybeSingle().throwOnError(),
    client.from("inquiries").select(PERSON+",preferred_time").eq("id", job.inquiry_id).maybeSingle<Work["person"]>().throwOnError(),
    lookup(client, job.inquiry_id),
    client.from(CONTROLS).select("paused,disabled").single().throwOnError(),
  ]);
  if (!event.data || !owner.data || controls.data.paused || controls.data.disabled.includes("booking")) return null;
  return { ...job, person: owner.data, current, mailbox, disabled: controls.data.disabled,
    thread: event.data.thread_id, message: event.data.message_id, refs: event.data.evidence.sources };
}

async function processClaim(client: Client, mailbox: string, claim: Claim, until: number): Promise<Outcome> {
  const work = await load(client, mailbox, claim);
  if (!work) return { state: "stale", reason: "inactive" };
  const [connection, deny] = await Promise.all([connect(mailbox, false), blocked()]);
  const ctx = { db: client, today: todayInClientSessionTimeZone() };
  return evaluate(work, {
    read: <T>(path: string) => {
      if (Date.now() + 8500 >= until) throw new DOMException("Deadline", "TimeoutError");
      return connection.read<T>(path);
    },
    blocked: deny,
    extract: input => extractOnce(input, {
      reserve: async (model,amount,limit) => {
        const budget = await budgetStatus();
        if (!aiApproved() || budget.spend === null || budget.spend >= budget.budget ||
          Date.now() + 30000 >= until || !["review","prepare"].includes(permittedMode(work.mode))) return false;
        const { data } = await client.rpc("crm_reserve",{p_id:claim.id,p_lease:claim.lease,p_model:model,p_amount:amount,p_limit:limit}).throwOnError();
        return data === true;
      },
      settle: async (cost,usage) => {
        const { data } = await client.rpc("crm_settle",{p_id:claim.id,p_cost:cost,p_usage:usage}).throwOnError();
        return data === true;
      },
    }),
    preflight: async source => documentRoles(await automaticPreflight(ctx, work.person, work.current, source), work.person),
  });
}

async function finish(client: Client, claim: Claim, result: Outcome) {
  const mode = handoffMode();
  if (mode === "off" || (mode === "shadow" && result.source) || (mode !== "prepare" && result.payload)) return;
  const args = { p_id: claim.id, p_lease: claim.lease, p_result: result };
  const { error } = await client.rpc("crm_finish", args);
  if (!error) return;
  // Only a confirmed Postgres rollback can be recorded as a blocker. Never repeat the payload.
  if (!result.payload || (error.code !== "P0001" && error.code !== "23505")) throw error;
  if (error.message.includes("crm_expired")) return;
  const reason = error.message.includes("crm_template_changed") ? "template" :
    error.message.includes("booking_overlap") ? "availability" :
    error.message.includes("bundle_existing_documents") ? "documents" : "validation";
  const source = reason !== "validation" && result.source ? { ...result.source, status:"review" } : undefined;
  await client.rpc("crm_finish", { ...args, p_result: { state: "needs_review", reason, source, decision: result.decision } }).throwOnError();
}

export function repository(client: Client, mailbox: string, until: number): Queue {
  return {
    claim: async () => {
      const lease = randomUUID();
      const { data } = await client.rpc("crm_claim", { p_mailbox: mailbox, p_lease: lease }).throwOnError();
      return data[0] ? { id: data[0].id, lease } : null;
    },
    process: claim => processClaim(client, mailbox, claim, until),
    finish: (claim, outcome) => finish(client, claim, outcome),
  };
}

export async function scheduledBookings(mailbox: string, until: number) {
  if (handoffMode() === "off" || Date.now() + 9000 >= until) return;
  try {
    await runQueue(repository(db(), mailbox, until), until);
  } catch {
    console.error("[crm] worker interrupted, inspect the queue");
  }
}
