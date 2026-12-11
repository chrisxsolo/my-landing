// Server-only: money received on an invoice.
//
// A payment is never taken from a client's click. It exists only once the
// photographer records it here, and what is recorded is one row in the
// existing ledger (`payments`) that carries the invoice's id. Revenue, the
// Clients badge, the calendar and the portal therefore see invoice payments
// exactly as they see every other confirmed payment, once.

import type { SupabaseClient } from "@supabase/supabase-js";
import { todayInClientSessionTimeZone } from "../clientSessions";
import { paymentFingerprint } from "../paymentFingerprint";
import { findDuplicateCandidates, loadNearbyLedger } from "../paymentLedgerMatches";
import type { MatchablePayment } from "../paymentMatching";
import { projectConfirmedPayment, type ProjectionStep } from "../paymentProjection";
import { revertBookingWithoutPayments } from "../paymentVoid";
import { InvoiceError, throwInvoiceError } from "./errors";
import { formatCents, parseMoneyToCents } from "./money";
import { invoiceStanding } from "./status";
import type { InvoiceRecord, RecordPaymentInput } from "./types";

const ADMIN_ACTOR = "admin";

export type RecordPaymentResult =
  | { outcome: "recorded" | "already_recorded"; paymentId: number; paidCents: number; bookingUpdated: boolean; bookingFailed: ProjectionStep[] }
  | { outcome: "possible_duplicate"; matches: MatchablePayment[] };

/** Noon UTC on the day the money arrived: a date-only payment that reads as the same calendar day in the studio's timezone. */
function receivedAt(receivedOn: string): string {
  return `${receivedOn}T12:00:00.000Z`;
}

/** The ledger's payment type, from where this payment falls in the invoice. */
function paymentTypeFor(record: InvoiceRecord, amountCents: number, paidBefore: number): "deposit_1" | "deposit_2" | "full" | "other" {
  if (paidBefore === 0 && amountCents >= record.invoice.total_cents) return "full";
  if (paidBefore === 0) return "deposit_1";
  const earlier = record.payments.filter((payment) => payment.status === "active").length;
  return earlier === 1 ? "deposit_2" : "other";
}

function ledgerNote(record: InvoiceRecord, input: RecordPaymentInput): string {
  return [`Recorded on invoice #${record.invoice.invoice_number}`, input.reference && `Ref ${input.reference}`, input.note].filter(Boolean).join(" · ");
}

function parsedAmount(input: RecordPaymentInput): number {
  const cents = parseMoneyToCents(input.amount);
  if (!cents) throw new InvoiceError("invoice_payment_invalid_amount", 400, "Enter a payment amount greater than zero.");
  if (input.received_on > todayInClientSessionTimeZone()) {
    throw new InvoiceError("invoice_payment_future_date", 400, "The date received cannot be in the future.");
  }
  return cents;
}

async function lookAlikes(db: SupabaseClient, record: InvoiceRecord, amountCents: number, input: RecordPaymentInput): Promise<MatchablePayment[]> {
  const candidate = {
    inquiry_id: record.invoice.inquiry_id, client_name: record.invoice.client_name, client_email: record.invoice.client_email,
    amount_cents: amountCents, method: input.method, paid_at: receivedAt(input.received_on),
  };
  const nearby = await loadNearbyLedger(db, [candidate]);
  return findDuplicateCandidates([candidate], nearby).flatMap((found) => found.matches);
}

/**
 * The booking is marked paid once the first scheduled payment (the retainer)
 * is covered, through the same projection every confirmed payment uses. A
 * payment smaller than the retainer is recorded and waits for the rest.
 */
async function updateBooking(db: SupabaseClient, record: InvoiceRecord, amountCents: number, input: RecordPaymentInput, paymentType: string) {
  const paidNow = [...record.payments.filter((payment) => payment.status === "active"), { amount_cents: amountCents, paid_at: receivedAt(input.received_on) }];
  const first = invoiceStanding(record.invoice, record.schedule, paidNow, todayInClientSessionTimeZone()).installments[0];
  if (!record.invoice.inquiry_id || (first && first.remainingCents > 0)) return { bookingUpdated: false, bookingFailed: [] as ProjectionStep[] };
  const result = await projectConfirmedPayment(db, {
    inquiry_id: record.invoice.inquiry_id, client_name: record.invoice.client_name, client_email: record.invoice.client_email,
    amount: formatCents(amountCents), method: input.method, payment_type: paymentType,
    paid_at: receivedAt(input.received_on), session_date: record.invoice.session_date,
  }, new Date().toISOString());
  return { bookingUpdated: result.failed.length === 0 && !result.deferred, bookingFailed: result.failed };
}

/**
 * A simulated payment on a practice invoice. It is written to the practice
 * payments table and nowhere else: no ledger row, no look-alike search in the
 * ledger, no booking to mark paid.
 */
async function recordPracticePayment(db: SupabaseClient, record: InvoiceRecord, amountCents: number, input: RecordPaymentInput): Promise<RecordPaymentResult> {
  const paidBefore = record.payments.filter((payment) => payment.status === "active").reduce((total, payment) => total + payment.amount_cents, 0);
  const { data, error } = await db.rpc("record_practice_invoice_payment", {
    p_invoice_id: record.invoice.id, p_amount_cents: amountCents, p_method: input.method, p_paid_at: receivedAt(input.received_on),
    p_payment_type: paymentTypeFor(record, amountCents, paidBefore), p_note: ledgerNote(record, input),
    p_idempotency_key: input.idempotency_key, p_allow_overpayment: input.allow_overpayment, p_actor: ADMIN_ACTOR,
  });
  if (error) throwInvoiceError("record practice payment", error);
  const saved = data as { payment_id: number; duplicate: boolean; paid_cents: number };
  return { outcome: saved.duplicate ? "already_recorded" : "recorded", paymentId: saved.payment_id, paidCents: saved.paid_cents, bookingUpdated: false, bookingFailed: [] };
}

/**
 * Records one payment. The same idempotency key always yields the same
 * ledger row, so a double click or a retried request cannot count money
 * twice; a payment that merely looks like one already in the ledger is
 * returned for the photographer to confirm.
 */
export async function recordInvoicePayment(db: SupabaseClient, record: InvoiceRecord, input: RecordPaymentInput): Promise<RecordPaymentResult> {
  const amountCents = parsedAmount(input);
  if (record.invoice.is_practice) return recordPracticePayment(db, record, amountCents, input);
  if (!input.confirm_duplicate) {
    const matches = await lookAlikes(db, record, amountCents, input);
    if (matches.length) return { outcome: "possible_duplicate", matches };
  }

  const paidBefore = record.payments.filter((payment) => payment.status === "active").reduce((total, payment) => total + payment.amount_cents, 0);
  const paymentType = paymentTypeFor(record, amountCents, paidBefore);
  const sourceTxnId = `invoice:${input.idempotency_key}`;
  const { data, error } = await db.rpc("record_invoice_payment", {
    p_invoice_id: record.invoice.id, p_amount_cents: amountCents, p_method: input.method, p_paid_at: receivedAt(input.received_on),
    p_payment_type: paymentType, p_note: ledgerNote(record, input), p_fingerprint: paymentFingerprint({ sourceTxnId, amountCents, paidAt: input.received_on }),
    p_source_txn_id: sourceTxnId, p_allow_overpayment: input.allow_overpayment, p_actor: ADMIN_ACTOR,
  });
  if (error) throwInvoiceError("record payment", error);

  const saved = data as { payment_id: number; duplicate: boolean; paid_cents: number };
  if (saved.duplicate) return { outcome: "already_recorded", paymentId: saved.payment_id, paidCents: saved.paid_cents, bookingUpdated: false, bookingFailed: [] };
  const booking = await updateBooking(db, record, amountCents, input, paymentType);
  return { outcome: "recorded", paymentId: saved.payment_id, paidCents: saved.paid_cents, ...booking };
}

/** Takes a wrongly recorded payment off the invoice. The ledger row stays, voided, with the reason in the invoice's history. */
export async function reverseInvoicePayment(db: SupabaseClient, invoiceId: string, paymentId: number, reason: string, practice = false): Promise<{ bookingReverted: boolean }> {
  const { data, error } = await db.rpc(practice ? "reverse_practice_invoice_payment" : "reverse_invoice_payment", { p_invoice_id: invoiceId, p_payment_id: paymentId, p_reason: reason, p_actor: ADMIN_ACTOR });
  if (error) throwInvoiceError("reverse payment", error);
  const inquiryId = (data as { inquiry_id: number | null }).inquiry_id;
  return { bookingReverted: inquiryId ? await revertBookingWithoutPayments(db, inquiryId) : false };
}

/** Applies a payment already in the ledger for the same booking to this invoice. */
export async function attachInvoicePayment(db: SupabaseClient, invoiceId: string, paymentId: number): Promise<void> {
  const { error } = await db.rpc("attach_invoice_payment", { p_invoice_id: invoiceId, p_payment_id: paymentId, p_actor: ADMIN_ACTOR });
  if (error) throwInvoiceError("attach payment", error);
}
