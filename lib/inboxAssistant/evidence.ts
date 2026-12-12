import { handoffMode } from "@/lib/crmOrchestration/policy";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { escapeIlikePattern } from "@/lib/clientSessions";
import { computeInquiryReconciliation, INQUIRY_STATUS, normalizeEmail } from "@/lib/inquiryReconcile";
import { RECONCILE_SELECT, toSnapshot, type ReconcileRow } from "@/lib/inquiryReconcileGmail";
import { CREATION_SKEW_MS, INQUIRIES_TABLE } from "@/lib/inquiryFollowUp/types";
import { loadEvidenceDocuments, sentDocumentLinks, type Documents } from "./evidenceDocuments";
import { scheduleEvidence } from "./evidenceSchedule";
import type { Context, Mail } from "./types";

type Inquiry = ReconcileRow & {
  name: string; session_date: string | null; preferred_time: string | null; location: string | null;
};
type Decision = { inquiryId: number | null; reason?: string; canDraft: boolean };
const CLOSED = new Set<string>([INQUIRY_STATUS.ARCHIVED, INQUIRY_STATUS.NOT_INTERESTED, INQUIRY_STATUS.MANUAL]);
const SELECT = RECONCILE_SELECT + ",name,session_date,preferred_time,location";
const LINK = "Choose the correct inquiry for this Gmail thread.";
const MISSING = "No matching inquiry. Review the conversation in Gmail.";
const client = (message: Mail) => message.sent ? message.to : message.from;

async function bySender(db: SupabaseClient, email: string) {
  // PostgREST treats * as %, and email addresses can contain LIKE wildcards.
  if (!/^[^\s,*()<>@]+@[^\s,*()<>@]+\.[^\s,*()<>@]+$/.test(email)) return [];
  const literal = escapeIlikePattern(email);
  const { data, error } = await db.from(INQUIRIES_TABLE).select(SELECT).ilike("email", literal)
    .order("created_at", { ascending: false }).returns<Inquiry[]>();
  if (error) throw error;
  return data.filter(row => normalizeEmail(row.email) === email);
}

export async function candidates(email: string, threadId: string) {
  const rows = await bySender(createSupabaseAdminClient(), email);
  return rows.filter(row => !CLOSED.has(row.status))
    .sort((a, b) => Number(b.gmail_thread_ids?.includes(threadId)) - Number(a.gmail_thread_ids?.includes(threadId)))
    .map(({ id, name }) => ({ id, name }));
}

async function resolveInquiry(db: SupabaseClient, ctx: Context, current: Mail, messages: Mail[]) {
  const email = client(current);
  const rows = await bySender(db, email);
  if (!rows.length) return { reason: MISSING };
  const links = current.sent ? await sentDocumentLinks(db, current.id, email) : [];
  if (links.length > 1 || (links.length && !links[0])) return { reason: LINK };
  if (ctx.linkedId && links.length && links[0] !== ctx.linkedId) return { reason: LINK };
  const pinned = ctx.linkedId ?? links[0];
  if (!pinned && rows.length > 1) return { reason: LINK };
  const matches = rows.filter(row => pinned ? row.id === pinned : row.gmail_thread_ids?.includes(ctx.threadId));
  const row = matches[0];
  if (matches.length !== 1 || CLOSED.has(row.status)) return { reason: LINK };
  // The legacy dashboard may attach every thread for an address to every
  // inquiry. A thread that predates the record needs a manual association.
  if (!pinned && Date.parse(messages[0].at) < Date.parse(row.created_at) - CREATION_SKEW_MS) return { reason: LINK };
  if (Date.parse(current.at) < Date.parse(row.created_at) - CREATION_SKEW_MS) return { reason: LINK };
  return { row };
}

// Legacy reconciliation copied the precise issue timestamp to the outbound
// watermark, even if delivery failed. Keep unrelated or manual evidence.
function verifiedSnapshot(row: Inquiry, documents: Documents) {
  const snapshot = toSnapshot(row);
  const issued = [documents.invoiceIssued, documents.contractIssued].filter(Boolean);
  const same = (at: string | null) => !!at && issued.includes(at);
  return {
    ...snapshot,
    invoiceSentAt: same(snapshot.invoiceSentAt) ? documents.invoiceSent : snapshot.invoiceSentAt,
    contractSentAt: same(snapshot.contractSentAt) ? documents.contractSent : snapshot.contractSentAt,
    lastOutboundAt: same(snapshot.lastOutboundAt) ? null : snapshot.lastOutboundAt,
    lastMessageAt: snapshot.lastMessageDirection === "outbound" && same(snapshot.lastMessageAt) ? null : snapshot.lastMessageAt,
  };
}

function updates(row: Inquiry, messages: Mail[], documents: Documents) {
  const since = Date.parse(row.created_at) - CREATION_SKEW_MS;
  const relevant = messages.filter(m => Date.parse(m.at) >= since);
  const snapshot = verifiedSnapshot(row, documents);
  const stale = !!snapshot.lastMessageAt && Date.parse(snapshot.lastMessageAt) > Date.parse(relevant.at(-1)!.at);
  const session = stale ? { patch: {}, reason: undefined } : scheduleEvidence(row, relevant, documents.signed);
  const state = computeInquiryReconciliation(snapshot, relevant.map(m => ({
    id: m.id, at: m.at, fromEmail: m.from, threadId: m.threadId, direction: m.sent ? "outbound" : "inbound",
  })));
  // A payment or booking flag alone must not promote a new conversation.
  const { status, ...metadata } = state.updates;
  const patch = {
    ...(!stale && metadata),
    ...(!stale && status && (row.reply_sent_at || metadata.reply_sent_at) ? { status } : {}),
    ...(!row.invoice_sent_at && documents.invoiceSent && { invoice_sent_at: documents.invoiceSent }),
    ...(!row.contract_sent_at && documents.contractSent && { contract_sent_at: documents.contractSent }),
    ...session.patch,
  };
  return {
    patch, needsReply: state.needsReply, reason: session.reason ?? documents.reason,
    refs: [...relevant.map(message => "gmail:" + message.id), ...documents.refs],
  };
}

async function apply(db: SupabaseClient, ctx: Context, row: Inquiry, changes: ReturnType<typeof updates>, latest: boolean) {
  await ctx.guard();
  const mode = latest ? handoffMode() : "off";
  const { data, error } = await db.rpc(mode === "off" ? "inbox_apply_evidence" : "crm_handoff", {
    ...(mode !== "off" && { p_mode: mode }),
    p_job: ctx.jobId, p_lease: ctx.lease, p_inquiry: row.id, p_expected: row,
    p_patch: changes.patch, p_refs: changes.refs,
  });
  if (error) throw error;
  return data === true;
}

export async function reconcile(ctx: Context): Promise<Decision> {
  const db = createSupabaseAdminClient();
  const messages = ctx.messages.filter(m => !m.draft).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const current = messages.find(m => m.id === ctx.messageId);
  if (!current || messages.some(m => m.threadId !== ctx.threadId || client(m) !== client(current)
    || !Number.isFinite(Date.parse(m.at)))) {
    return { inquiryId: null, canDraft: false, reason: "Check the conversation and recipients in Gmail." };
  }
  const { row, reason } = await resolveInquiry(db, ctx, current, messages);
  if (!row) return { inquiryId: null, canDraft: false, reason };
  const documents = await loadEvidenceDocuments(db, row.id, client(current));
  const changes = updates(row, messages, documents);
  const newer = row.last_message_at && Date.parse(row.last_message_at) > Date.parse(current.at);
  const latest = !newer && messages.at(-1) === current && messages.at(-2)?.at !== current.at;
  if (ctx.mode === "live" && !(await apply(db, ctx, row, changes, latest))) {
    return { inquiryId: row.id, canDraft: false, reason: "The booking changed. Check it before retrying." };
  }
  return {
    inquiryId: row.id, reason: changes.reason,
    canDraft: !current.sent && messages.at(-1) === current && changes.needsReply && !changes.reason && !newer,
  };
}
