import { z } from "zod";
import { scanMailbox, type Raw } from "@/lib/bookingApprovals/gmail";
import type { Approval, Inquiry, Source } from "@/lib/bookingApprovals/model";
import { inspectThread } from "@/lib/inboxAssistant/mail";
import { gmailId, cursor } from "@/lib/inboxAssistant/history";
import { InvoiceError } from "@/lib/invoices/errors";
import { parseSessionTime } from "@/lib/invoiceDraft/sessionTime";
import { clockOf } from "@/lib/invoiceDraft/localTime";
import { bookingDecision, permittedMode, type Decision, type Mode } from "./policy";
import { suggestion, type Extract } from "./extraction";
import type { documentRoles } from "./documents";

export type Work = {
  mailbox: string; message: string; thread: string; refs: string[]; mode: Mode; disabled: string[];
  inquiry_id: number; expected_revision: number; person: Inquiry & { preferred_time?: string | null }; current: Approval | null;
};
export type Services = {
  read: <T>(path: string) => Promise<T>;
  blocked: string[];
  extract?: Extract;
  preflight: (source: Source) => Promise<ReturnType<typeof documentRoles>>;
};
export type Outcome = {
  state: "succeeded" | "needs_review" | "retry_wait" | "failed" | "stale";
  reason: string; source?: Source; payload?: ReturnType<typeof documentRoles>; decision?: Decision;
};
class Unverified extends Error {}
const hold = (reason: string): Outcome => ({ state: "needs_review", reason });

function verify(work: Work, blocked: string[], messages: Raw[]) {
  const { mailbox, message, thread, refs } = work;
  if (!messages.length || messages.some(m => !gmailId(m.id) || !refs.includes("gmail:" + m.id) || m.threadId !== thread))
    throw new Unverified();
  const ref = { id: message, threadId: thread };
  const checked = inspectThread(messages, ref, [mailbox], blocked).messages;
  const expected = refs.filter(r => r.startsWith("gmail:") && r !== "gmail:" + work.current?.gmail_id);
  if (!checked || checked.length !== messages.length || checked.length !== expected.length ||
      checked.at(-1)?.id !== message || checked.some(m => m.draft ||
        (m.sent ? m.to : m.from) !== work.person.email.trim().toLowerCase())) throw new Unverified();
}

function blocker(error: unknown) {
  if (error instanceof z.ZodError || error instanceof Unverified) return "evidence";
  if (!(error instanceof InvoiceError) || error.status >= 500) throw error;
  const reasons = [
    [/travel/i, "travel"], [/quote|rate|price/i, "pricing"], [/calendar|hold|overlap|availability/i, "availability"],
    [/template|agreement|contract/i, "template"], [/returning|group|service|recipient/i, "identity"],
    [/time|date|future/i, "schedule"], [/existing|documents/i, "documents"], [/gallery/i, "gallery"],
  ] as const;
  return reasons.find(([pattern]) => pattern.test(error.message))?.[1] ?? "validation";
}

function route(work: Work, source: Source, decision: Decision): Outcome | undefined {
  const { current, person, disabled } = work;
  const mode = permittedMode(work.mode);
  if (mode === "shadow") return { state: "succeeded", reason: "shadow" };
  if (current?.preparation_id && !(current.gallery_id && current.contract_id && current.invoice_id)) return hold("partial");
  if (current?.source?.hash === source.hash) return { state: "succeeded", reason: "unchanged" };
  if (current?.intent) return hold("amendment");
  if (!current && !source.candidate && source.status==="proposed" &&
      !source.evidence.some(m=>/[$0-9]|\b(session|shoot|book\w*|date|time|proposal|package|grad\w*|sunset|golden hour|tomorrow|morning|afternoon)\b/i.test(m.excerpt)))
    return { state:"succeeded", reason:"unrelated" };
  if (current?.facts || current?.preparation_id || ["changed","cancelled"].includes(current?.source?.status ?? "")) return hold("changed");
  if (decision.agreement !== "agreed") return hold(decision.agreement);
  if (source.evidence[0]?.direction !== "photographer" || source.evidence[1]?.direction !== "client") return hold("direction");
  if (mode !== "prepare") return hold("manual");
  if (disabled.length) return hold("role_disabled");
  if (work.refs.filter(ref => ref.startsWith("gmail:")).length !== 2) return hold("prior_terms");
  if (person.preferred_time && person.preferred_time !== source.candidate?.time) {
    const time = parseSessionTime(person.preferred_time.replace(/\s+(?:PT|Pacific time)$/i, ""));
    if (time.kind !== "clock" || time.endMinutes !== null || clockOf(time.startMinutes) !== source.candidate?.time)
      return hold("schedule");
  }
  if (/legion of honor|pulgas water temple/i.test(source.candidate?.location ?? "")) return hold("venue_hours");
  const service = person.session_type?.toLowerCase().trim().replace(/^grad(s)?$/, "graduation");
  const key = source.candidate?.packageKey;
  if (service && !(key === "couples:proposal" ? service === "proposal" : key?.split(":")[0] === service)) return hold("identity");
  if (person.location && person.location.trim().toLowerCase() !== source.candidate?.location?.toLowerCase()) return hold("location");
}

export async function evaluate(work: Work, io: Services): Promise<Outcome> {
  const { person, current, mailbox } = work;
  if (permittedMode(work.mode) === "off" || (current?.revision ?? 0) !== work.expected_revision)
    return { state: "stale", reason: "revision" };
  const email = person.email.trim().toLowerCase();
  if (person.id !== work.inquiry_id || email === mailbox || io.blocked.includes(email) ||
      (current && (current.recipient !== email || current.inquiry_id !== person.id)) ||
      (current?.source && (current.source.account !== mailbox || current.source.email !== email))) return hold("identity");
  let source: Source;
  try {
    source = await scanMailbox(person, mailbox, io.read, current?.gmail_id, null, raw => verify(work, io.blocked, raw));
    cursor(source.cursor);
  } catch (err) {
    return hold(blocker(err));
  }
  const assisted = io.extract && permittedMode(work.mode)!=="shadow" && !current && work.refs.filter(r=>r.startsWith("gmail:")).length===2
    ? await suggestion(source, io.extract) : null;
  if (assisted) source = assisted;
  const decision = bookingDecision(source, current);
  const routed = assisted ? hold("suggestion") : route(work, source, decision);
  if (routed?.state === "succeeded" || routed?.reason === "partial") return { ...routed, decision };
  let outcome = routed;
  if (!outcome) {
    try {
      outcome = { state: "succeeded", reason: "prepared", payload: await io.preflight(source) };
    } catch (err) {
      outcome = hold(blocker(err));
    }
  }
  const profile = await io.read<{ emailAddress: string; historyId: string }>("/profile");
  if (profile.emailAddress?.toLowerCase() !== mailbox) return hold("identity");
  if (profile.historyId !== source.cursor) return { state: "retry_wait", reason: "mail_changed" };
  const evidence = source.evidence.map(m => /https?:|www\.|@|\b(?:token|secret|password|passcode|pin|code)\b|(?:\d[ ().-]*){10}/i.test(m.excerpt)
    ? {...m,excerpt:"Sensitive details omitted. Check Gmail."} : m);
  // Manual Sync can reuse this source by hash. A held agreement must stay on the owner review path.
  const status = outcome.state === "needs_review" && source.status === "agreed" ? "review" : source.status;
  return { ...outcome, source:{...source,evidence,status}, decision:assisted ? {...decision,method:"model_assisted"} : decision };
}
