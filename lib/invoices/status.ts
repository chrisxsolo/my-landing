// One answer to "where does this invoice stand", for the dashboard, the
// editor, the client page, the PDF and the email. Nothing else derives a
// status from payments or dates.

import type { ClientInvoiceStatus, InvoiceDisplayStatus, InvoiceStoredStatus } from "./constants";
import { allocatePayments, nextPaymentDue, type InstallmentState, type ReceivedPayment, type ScheduleLine } from "./schedule";

export interface StandingInput {
  status: InvoiceStoredStatus;
  total_cents: number;
  first_viewed_at: string | null;
  due_date: string | null;
}

/**
 * Whether the client is being asked for money, and why not when they are not:
 *   payment_due      a balance, and a scheduled payment to make next
 *   schedule_missing a balance, but no scheduled payment left to ask for
 *   settled          a real total, all of it received
 *   nothing_due      a total of zero: nothing was ever owed
 *   void             cancelled
 * Only "settled" may be shown as paid. A missing next payment never means paid.
 */
export const INVOICE_SETTLEMENTS = ["payment_due", "schedule_missing", "settled", "nothing_due", "void"] as const;
export type InvoiceSettlement = (typeof INVOICE_SETTLEMENTS)[number];

export interface InvoiceStanding {
  paidCents: number;
  /** What is still owed; never negative. */
  outstandingCents: number;
  /** Money received beyond the total, if a payment was recorded over the balance. */
  creditCents: number;
  installments: InstallmentState[];
  next: InstallmentState | null;
  settlement: InvoiceSettlement;
  /** What to ask for now: the next installment's remainder, never more than the balance. Zero unless a payment is due. */
  dueNowCents: number;
  display: InvoiceDisplayStatus;
  client: ClientInvoiceStatus;
  /** The part of the outstanding balance whose due date has passed. */
  overdueCents: number;
}

function overdueCentsOf(invoice: StandingInput, installments: readonly InstallmentState[], outstandingCents: number, today: string): number {
  if (installments.length) {
    return installments.filter((line) => line.status === "overdue").reduce((total, line) => total + line.remainingCents, 0);
  }
  return invoice.due_date !== null && invoice.due_date < today ? outstandingCents : 0;
}

function displayStatus(invoice: StandingInput, paidCents: number, outstandingCents: number, overdueCents: number): InvoiceDisplayStatus {
  if (invoice.status === "draft" || invoice.status === "void") return invoice.status;
  if (outstandingCents === 0 && invoice.total_cents > 0) return "paid";
  if (overdueCents > 0) return "overdue";
  if (paidCents > 0) return "partially_paid";
  return invoice.first_viewed_at ? "viewed" : "sent";
}

function clientStatus(display: InvoiceDisplayStatus): ClientInvoiceStatus {
  if (display === "paid" || display === "overdue" || display === "partially_paid" || display === "void") return display;
  return "unpaid";
}

function settlementOf(invoice: StandingInput, outstandingCents: number, next: InstallmentState | null): InvoiceSettlement {
  if (invoice.status === "void") return "void";
  if (invoice.total_cents <= 0) return "nothing_due";
  if (outstandingCents === 0) return "settled";
  return next ? "payment_due" : "schedule_missing";
}

/**
 * `payments` are the active ledger payments attached to this invoice.
 * `today` is the studio's calendar date, YYYY-MM-DD.
 */
export function invoiceStanding(
  invoice: StandingInput, schedule: readonly ScheduleLine[], payments: readonly ReceivedPayment[], today: string,
): InvoiceStanding {
  const paidCents = payments.reduce((total, payment) => total + payment.amount_cents, 0);
  const outstandingCents = Math.max(invoice.total_cents - paidCents, 0);
  const installments = allocatePayments(schedule, payments, today);
  const overdueCents = invoice.status === "sent" ? overdueCentsOf(invoice, installments, outstandingCents, today) : 0;
  const display = displayStatus(invoice, paidCents, outstandingCents, overdueCents);
  const next = nextPaymentDue(installments);
  const settlement = settlementOf(invoice, outstandingCents, next);
  return {
    paidCents,
    outstandingCents,
    creditCents: Math.max(paidCents - invoice.total_cents, 0),
    installments,
    next,
    settlement,
    dueNowCents: settlement === "payment_due" && next ? Math.min(next.remainingCents, outstandingCents) : 0,
    display,
    client: clientStatus(display),
    overdueCents,
  };
}

/** The dashboard's "Unpaid" filter: issued, nothing received yet, whether or not it is late. */
export function isUnpaid(standing: InvoiceStanding, status: InvoiceStoredStatus): boolean {
  return status === "sent" && standing.paidCents === 0 && standing.outstandingCents > 0;
}
