// Server-only: a client's "I've sent my payment" report, from filing to review.
//
// A report is a claim. Nothing in this file records money, changes a balance
// or touches a booking: the only way a payment reaches the ledger is the
// photographer recording it (payments.ts). A report is then marked verified
// against that ledger row, or dismissed.

import type { SupabaseClient } from "@supabase/supabase-js";
import { INVOICE_PAYMENT_REPORTS_TABLE, type ClientPaymentMethod } from "./constants";
import { InvoiceError, throwInvoiceError } from "./errors";
import { parseMoneyToCents } from "./money";
import { paymentInstructionsFor } from "./settings";
import { invoiceStanding } from "./status";
import type { InvoicePaymentReportRow, InvoiceRecord, InvoiceSettings, PaymentReportInput } from "./types";

const ADMIN_ACTOR = "admin";
/** Open reports one invoice may hold, and reports it may receive in a day. Enforced in the database, under the invoice's lock. */
export const MAX_PENDING_REPORTS = 3;
export const MAX_REPORTS_PER_DAY = 8;
const MAX_REPORTS_LOADED = 50;
/** How long a client is told that a report was closed without a matching payment. */
const CLOSED_NOTICE_DAYS = 14;
const DAY_MS = 86_400_000;

export type SubmitReportOutcome = "created" | "replayed" | "duplicate_pending";
export interface SubmittedReport { outcome: SubmitReportOutcome; report: InvoicePaymentReportRow }

/** What the client's page may know about a report: no ids, no review notes, no notice state, nothing from the ledger. */
export interface PublicPaymentReport { method: ClientPaymentMethod; amountCents: number; reportedAt: string }

export interface PublicPaymentReports {
  /** Reported and waiting for the studio to verify, newest first. */
  pending: PublicPaymentReport[];
  /** The latest report, when the studio closed it without matching a payment and nothing newer is waiting. */
  closed: PublicPaymentReport | null;
  /** False once the invoice holds as many open reports as it may. */
  canReport: boolean;
}

/** Off only when INVOICE_PAYMENT_REPORTS=off: the page then shows payment instructions alone and the route refuses. */
export function paymentReportsEnabled(): boolean {
  return (process.env.INVOICE_PAYMENT_REPORTS ?? "").trim().toLowerCase() !== "off";
}

const toPublic = (report: InvoicePaymentReportRow): PublicPaymentReport => ({
  method: report.method, amountCents: report.amount_cents, reportedAt: report.reported_at,
});

/** `reports` newest first, as loadPaymentReports returns them. */
export function publicPaymentReports(reports: readonly InvoicePaymentReportRow[], now: Date = new Date()): PublicPaymentReports {
  const pending = reports.filter((report) => report.status === "pending");
  const latest = reports[0];
  const recentlyClosed = latest?.status === "dismissed" && latest.reviewed_at !== null
    && now.getTime() - new Date(latest.reviewed_at).getTime() < CLOSED_NOTICE_DAYS * DAY_MS;
  return {
    pending: pending.map(toPublic),
    closed: recentlyClosed && latest ? toPublic(latest) : null,
    canReport: pending.length < MAX_PENDING_REPORTS,
  };
}

/** Every report on one invoice, newest first. */
export async function loadPaymentReports(db: SupabaseClient, invoiceId: string): Promise<InvoicePaymentReportRow[]> {
  const { data, error } = await db.from(INVOICE_PAYMENT_REPORTS_TABLE).select("*")
    .eq("invoice_id", invoiceId).order("reported_at", { ascending: false }).limit(MAX_REPORTS_LOADED);
  if (error) throwInvoiceError("load payment reports", error);
  return (data ?? []) as InvoicePaymentReportRow[];
}

/**
 * Reports are an add-on to an invoice. When they cannot be read, the invoice
 * itself still opens: the failure is logged and the caller gets `fallback`.
 */
export async function reportsOr<T>(read: Promise<T>, fallback: T, where: string): Promise<T> {
  try {
    return await read;
  } catch (error) {
    console.error(`[invoices] payment reports could not be read (${where})`, error);
    return fallback;
  }
}

async function hasReportWithKey(db: SupabaseClient, invoiceId: string, key: string): Promise<boolean> {
  const { data, error } = await db.from(INVOICE_PAYMENT_REPORTS_TABLE).select("id").eq("invoice_id", invoiceId).eq("idempotency_key", key).limit(1);
  if (error) throwInvoiceError("look up payment report", error);
  return (data ?? []).length > 0;
}

/**
 * The report a payment is about to be recorded against. Refused unless it is
 * still waiting on this invoice, so a stale tab cannot write money for a
 * report that was already verified or dismissed.
 */
export async function requirePendingReport(db: SupabaseClient, invoiceId: string, reportId: string): Promise<InvoicePaymentReportRow> {
  const { data, error } = await db.from(INVOICE_PAYMENT_REPORTS_TABLE).select("*").eq("invoice_id", invoiceId).eq("id", reportId).maybeSingle();
  if (error) throwInvoiceError("load payment report", error);
  if (!data) throw new InvoiceError("payment_report_not_found", 404, "That payment report is not on this invoice.");
  const report = data as InvoicePaymentReportRow;
  if (report.status !== "pending") {
    throw new InvoiceError("payment_report_already_resolved", 409, `This report was already ${report.status}. Nothing was recorded. Reload the invoice to see where it stands.`);
  }
  return report;
}

/** How many reports are waiting for review on each invoice that has any. */
export async function pendingReportCounts(db: SupabaseClient): Promise<Map<string, number>> {
  const { data, error } = await db.from(INVOICE_PAYMENT_REPORTS_TABLE).select("invoice_id").eq("status", "pending").limit(1000);
  if (error) throwInvoiceError("count payment reports", error);
  const counts = new Map<string, number>();
  for (const row of (data ?? []) as { invoice_id: string }[]) counts.set(row.invoice_id, (counts.get(row.invoice_id) ?? 0) + 1);
  return counts;
}

/**
 * What the report claims, checked against the invoice as the server sees it.
 * The database checks all of this again under the invoice's lock; this pass
 * exists so a client is told what is wrong in plain words first.
 */
function claimedCents(record: InvoiceRecord, settings: InvoiceSettings, input: PaymentReportInput, today: string): number {
  const cents = parseMoneyToCents(input.amount);
  if (!cents) throw new InvoiceError("payment_report_invalid_amount", 400, "Enter the amount you sent, in dollars and cents.");
  const active = record.payments.filter((payment) => payment.status === "active");
  const standing = invoiceStanding(record.invoice, record.schedule, active, today);
  if (record.invoice.status !== "sent" || standing.settlement === "void" || standing.settlement === "schedule_missing") {
    throw new InvoiceError("payment_report_not_payable", 409, "This invoice is not taking payments right now. Contact the studio.");
  }
  if (standing.settlement !== "payment_due") throw new InvoiceError("payment_report_nothing_owed", 409, "Nothing is owed on this invoice.");
  if (!paymentInstructionsFor(settings, record.invoice.invoice_number).methods.some((method) => method.method === input.method)) {
    throw new InvoiceError("payment_report_method_unavailable", 409, "That payment method is not available for this invoice.");
  }
  if (cents > standing.outstandingCents) {
    throw new InvoiceError("payment_report_over_balance", 409, "That is more than the balance on this invoice. If you paid extra, contact the studio.");
  }
  return cents;
}

/**
 * Files one report for the invoice a verified client link opened. The same
 * idempotency key always returns the same report, and an identical report that
 * is still waiting is returned instead of a second one unless the client said
 * it is a separate transfer. Only "created" is new work for the studio.
 */
export async function submitPaymentReport(
  db: SupabaseClient, record: InvoiceRecord, settings: InvoiceSettings, input: PaymentReportInput, today: string,
): Promise<SubmittedReport> {
  // A request the server already answered gets that answer again, even if the invoice has been paid or changed since.
  const repeat = await hasReportWithKey(db, record.invoice.id, input.idempotency_key);
  const amountCents = repeat ? parseMoneyToCents(input.amount) ?? 0 : claimedCents(record, settings, input, today);
  const { data, error } = await db.rpc("submit_invoice_payment_report", {
    p_invoice_id: record.invoice.id, p_link_version: record.invoice.link_version, p_idempotency_key: input.idempotency_key,
    p_method: input.method, p_amount_cents: amountCents, p_payer_name: input.payer_name, p_reference: input.reference,
    p_separate: input.separate_transfer, p_max_pending: MAX_PENDING_REPORTS, p_max_daily: MAX_REPORTS_PER_DAY,
  });
  if (error) throwInvoiceError("file payment report", error);
  return data as SubmittedReport;
}

export interface ResolvedReport { replayed: boolean; report: InvoicePaymentReportRow }

/** Marks a report verified by a payment that is already in the ledger on this invoice. Writes no money. Safe to repeat. */
export async function verifyPaymentReport(db: SupabaseClient, invoiceId: string, reportId: string, paymentId: number): Promise<ResolvedReport> {
  const { data, error } = await db.rpc("resolve_invoice_payment_report", {
    p_invoice_id: invoiceId, p_report_id: reportId, p_resolution: "verified", p_payment_id: paymentId, p_note: null, p_actor: ADMIN_ACTOR,
  });
  if (error) throwInvoiceError("verify payment report", error);
  return data as ResolvedReport;
}

/** Closes a report without a payment. Only the report changes; the client can report again. Safe to repeat. */
export async function dismissPaymentReport(db: SupabaseClient, invoiceId: string, reportId: string, note: string): Promise<ResolvedReport> {
  const { data, error } = await db.rpc("resolve_invoice_payment_report", {
    p_invoice_id: invoiceId, p_report_id: reportId, p_resolution: "dismissed", p_payment_id: null, p_note: note, p_actor: ADMIN_ACTOR,
  });
  if (error) throwInvoiceError("dismiss payment report", error);
  return data as ResolvedReport;
}
