// Server-only: every read and write of native invoices. Routes and pages go
// through here; nothing else names the invoice tables or functions.

import { fetchAllPages } from "../supabasePaging";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_LINK_DAYS, INVOICES_TABLE, INVOICE_EMAILS_TABLE, INVOICE_EVENTS_TABLE, INVOICE_ITEMS_TABLE, INVOICE_PRACTICE_PAYMENTS_TABLE, INVOICE_SCHEDULE_TABLE,
  LEDGER_TABLE, PRACTICE_PAYMENT_SOURCE,
} from "./constants";
import { throwInvoiceError } from "./errors";
import type {
  InvoiceContent, InvoiceEmailRow, InvoiceEventRow, InvoiceItemRow, InvoicePaymentRow, InvoiceRecord, InvoiceRow, InvoiceScheduleRow,
} from "./types";

const PAYMENT_COLUMNS = "id,invoice_id,inquiry_id,amount_cents,method,payment_type,note,status,paid_at,source";
const PRACTICE_PAYMENT_COLUMNS = "id,invoice_id,amount_cents,method,payment_type,note,status,paid_at";
const ADMIN_ACTOR = "admin";
const INVOICE_BATCH = 80;
/** One client never has more live documents than this; a bound, not a page size. */
const MAX_CLIENT_DOCUMENTS = 25;

export interface SavedInvoice { id: string; invoice_number: number; revision: number; total_cents: number }

function groupBy<T extends { invoice_id: string | null }>(rows: readonly T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    if (!row.invoice_id) continue;
    groups.set(row.invoice_id, [...(groups.get(row.invoice_id) ?? []), row]);
  }
  return groups;
}

/** Simulated payments on practice invoices, in the shape of a ledger payment. They are read from their own table and never from the ledger. */
async function loadPracticePayments(db: SupabaseClient, ids: readonly string[]): Promise<InvoicePaymentRow[]> {
  if (!ids.length) return [];
  const rows = await fetchAllPages<InvoicePaymentRow>((from, to) =>
    db.from(INVOICE_PRACTICE_PAYMENTS_TABLE).select(PRACTICE_PAYMENT_COLUMNS)
      .in("invoice_id", ids).order("paid_at").order("id").range(from, to), "practice payments");
  return rows.map(row => ({ ...row, inquiry_id: null, source: PRACTICE_PAYMENT_SOURCE }));
}

async function loadChildren(db: SupabaseClient, ids: readonly string[]) {
  const [items, schedule, payments] = await Promise.all([
    fetchAllPages<InvoiceItemRow>((from, to) => db.from(INVOICE_ITEMS_TABLE).select("*")
      .in("invoice_id", ids).order("position").order("id").range(from, to), "invoice items"),
    fetchAllPages<InvoiceScheduleRow>((from, to) => db.from(INVOICE_SCHEDULE_TABLE).select("*")
      .in("invoice_id", ids).order("position").order("id").range(from, to), "installments"),
    fetchAllPages<InvoicePaymentRow>((from, to) => db.from(LEDGER_TABLE).select(PAYMENT_COLUMNS)
      .in("invoice_id", ids).order("paid_at").order("id").range(from, to), "payments"),
  ]);
  return { items: groupBy(items), schedule: groupBy(schedule), payments: groupBy(payments) };
}

// Bound UUID list length in PostgREST query strings independently of the response row cap.
async function toRecords(db: SupabaseClient, invoices: readonly InvoiceRow[]): Promise<InvoiceRecord[]> {
  const records: InvoiceRecord[] = [];
  for (let start = 0; start < invoices.length; start += INVOICE_BATCH) {
    records.push(...await loadBatch(db, invoices.slice(start, start + INVOICE_BATCH)));
  }
  return records;
}

async function loadBatch(db: SupabaseClient, invoices: readonly InvoiceRow[]): Promise<InvoiceRecord[]> {
  const [children, practice] = await Promise.all([
    loadChildren(db, invoices.map((invoice) => invoice.id)),
    loadPracticePayments(db, invoices.filter((invoice) => invoice.is_practice).map((invoice) => invoice.id)),
  ]);
  const practicePayments = groupBy(practice);
  return invoices.map((invoice) => ({
    invoice,
    items: children.items.get(invoice.id) ?? [],
    schedule: children.schedule.get(invoice.id) ?? [],
    payments: (invoice.is_practice ? practicePayments : children.payments).get(invoice.id) ?? [],
  }));
}

export async function loadInvoiceRecord(db: SupabaseClient, id: string): Promise<InvoiceRecord | null> {
  const { data, error } = await db.from(INVOICES_TABLE).select("*").is("deleted_at", null).eq("id", id).maybeSingle<InvoiceRow>();
  if (error) throwInvoiceError("load invoice", error);
  return data ? (await toRecords(db, [data]))[0] : null;
}

/** Every invoice, newest first, real ones ahead of practice so a rehearsal can never push a real invoice out of the read. */
export async function listInvoiceRecords(db: SupabaseClient): Promise<InvoiceRecord[]> {
  const rows = await fetchAllPages<InvoiceRow>((from, to) => db.from(INVOICES_TABLE).select("*")
    .is("deleted_at", null).order("is_practice").order("invoice_number", { ascending: false })
    .order("id").range(from, to), "invoices");
  return toRecords(db, rows);
}

/** The invoices on one booking, newest first. */
export async function listInvoicesForInquiry(db: SupabaseClient, inquiryId: number): Promise<InvoiceRecord[]> {
  const { data, error } = await db.from(INVOICES_TABLE).select("*").is("deleted_at", null).eq("inquiry_id", inquiryId).order("invoice_number", { ascending: false });
  if (error) throwInvoiceError("list booking invoices", error);
  return toRecords(db, (data ?? []) as InvoiceRow[]);
}

/** The issued, real invoices addressed to one client email, newest first. `emailPattern` is an escaped ILIKE literal. */
export async function listIssuedInvoicesForClient(db: SupabaseClient, emailPattern: string): Promise<InvoiceRecord[]> {
  const { data, error } = await db.from(INVOICES_TABLE).select("*").is("deleted_at", null).eq("is_practice", false).eq("status", "sent")
    .ilike("client_email", emailPattern).order("invoice_number", { ascending: false }).limit(MAX_CLIENT_DOCUMENTS);
  if (error) throwInvoiceError("list client invoices", error);
  return toRecords(db, (data ?? []) as InvoiceRow[]);
}

/**
 * Creates the invoice when `id` is null, otherwise replaces its content.
 * `expectedRevision` is the revision the editor loaded; a save from a stale
 * editor is refused.
 */
export async function saveInvoice(db: SupabaseClient, id: string | null, expectedRevision: number, content: InvoiceContent): Promise<SavedInvoice> {
  const fields = content.pricingSnapshot === undefined ? content.fields : { ...content.fields, pricing_snapshot: content.pricingSnapshot };
  const { data, error } = await db.rpc("save_invoice", {
    p_id: id, p_expected_revision: expectedRevision, p_fields: fields, p_items: content.items, p_schedule: content.schedule, p_actor: ADMIN_ACTOR,
  });
  if (error) throwInvoiceError("save invoice", error);
  return data as SavedInvoice;
}

/** A new practice invoice. The database marks it practice and numbers it from the practice range. */
export async function createPracticeInvoice(db: SupabaseClient, content: InvoiceContent): Promise<SavedInvoice> {
  const { data, error } = await db.rpc("create_practice_invoice", { p_fields: content.fields, p_items: content.items, p_schedule: content.schedule, p_actor: ADMIN_ACTOR });
  if (error) throwInvoiceError("create practice invoice", error);
  return data as SavedInvoice;
}

/** Draft to issued. Safe to call on an invoice that is already issued. */
export async function issueInvoice(db: SupabaseClient, id: string): Promise<{ already_issued: boolean }> {
  const { data, error } = await db.rpc("issue_invoice", { p_id: id, p_link_days: DEFAULT_LINK_DAYS, p_actor: ADMIN_ACTOR });
  if (error) throwInvoiceError("issue invoice", error);
  return data as { already_issued: boolean };
}

export async function voidInvoice(db: SupabaseClient, id: string, reason: string): Promise<void> {
  const { error } = await db.rpc("void_invoice", { p_id: id, p_reason: reason, p_actor: ADMIN_ACTOR });
  if (error) throwInvoiceError("void invoice", error);
}

/** Replaces the client link; every earlier link for this invoice stops working. */
export async function rotateInvoiceLink(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db.rpc("rotate_invoice_link", { p_id: id, p_link_days: DEFAULT_LINK_DAYS, p_actor: ADMIN_ACTOR });
  if (error) throwInvoiceError("replace invoice link", error);
}

/** Deletes unsent drafts; removes voided documents while retaining their audit records. */
export async function deleteInvoiceDocument(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db.rpc("delete_invoice_document", { p_id: id });
  if (error) throwInvoiceError("delete invoice", error);
}

export async function recordInvoiceView(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db.rpc("record_invoice_view", { p_id: id });
  if (error) console.error("[invoices] could not record a view:", error);
}

export async function loadInvoiceEvents(db: SupabaseClient, id: string): Promise<InvoiceEventRow[]> {
  const { data, error } = await db.from(INVOICE_EVENTS_TABLE).select("*").eq("invoice_id", id).order("id", { ascending: false }).limit(200);
  if (error) throwInvoiceError("load invoice history", error);
  return (data ?? []) as InvoiceEventRow[];
}

const EMAIL_COLUMNS = "id,invoice_id,kind,idempotency_key,to_email,subject,status,error,created_at,sent_at";

/** The emails sent, or attempted, for this invoice, newest first. */
export async function loadInvoiceEmails(db: SupabaseClient, id: string): Promise<InvoiceEmailRow[]> {
  const { data, error } = await db.from(INVOICE_EMAILS_TABLE).select(EMAIL_COLUMNS).eq("invoice_id", id).order("created_at", { ascending: false }).limit(100);
  if (error) throwInvoiceError("load invoice emails", error);
  return (data ?? []) as InvoiceEmailRow[];
}

/** Adds a line to the invoice's history. A failure is logged, never thrown: the action it describes already happened. */
export async function logInvoiceEvent(db: SupabaseClient, id: string, kind: string, detail: Record<string, unknown> = {}, actor = ADMIN_ACTOR): Promise<void> {
  const { error } = await db.from(INVOICE_EVENTS_TABLE).insert({ invoice_id: id, kind, actor, detail });
  if (error) console.error(`[invoices] could not log "${kind}" for ${id}:`, error);
}

/** Active ledger payments on the booking that no invoice has claimed: money received before this invoice existed. */
export async function loadUnattachedPayments(db: SupabaseClient, inquiryId: number | null): Promise<InvoicePaymentRow[]> {
  if (inquiryId === null) return [];
  const { data, error } = await db.from(LEDGER_TABLE).select(PAYMENT_COLUMNS)
    .eq("inquiry_id", inquiryId).eq("status", "active").is("invoice_id", null).order("paid_at");
  if (error) throwInvoiceError("load booking payments", error);
  return (data ?? []) as unknown as InvoicePaymentRow[];
}
