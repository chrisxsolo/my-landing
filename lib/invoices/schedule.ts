import { pacificDay } from "@/lib/pacific";
// Payment schedules: how an invoice total is split into payments, and how
// the money received so far is spread across them.
//
// Payments are not tied to one installment. They fill the schedule in order
// (oldest payment first, first installment first), so a partial or an early
// payment always lands somewhere and the schedule can never disagree with
// the ledger about how much is still owed.

import { calculatePaymentScheduleCents, BOOKING_POLICY } from "../pricingCatalog";
import type { InvoiceScheduleKind } from "./constants";

export interface ScheduleLine {
  kind: InvoiceScheduleKind;
  label: string;
  amount_cents: number;
  due_date: string | null;
}

export interface ReceivedPayment {
  amount_cents: number;
  /** ISO timestamp or YYYY-MM-DD. */
  paid_at: string;
}

export type InstallmentStatus = "paid" | "partially_paid" | "unpaid" | "overdue";

export interface InstallmentState extends ScheduleLine {
  position: number;
  paidCents: number;
  remainingCents: number;
  status: InstallmentStatus;
  /** The day the payment that completed this installment arrived; null until it is fully paid. */
  receivedOn: string | null;
}

export const RETAINER_LABEL = "Initial retainer";
export const BALANCE_LABEL = "Remaining balance";
export const FULL_PAYMENT_LABEL = "Payment in full";

const sumCents = (rows: readonly { amount_cents: number }[]) => rows.reduce((total, row) => total + row.amount_cents, 0);

/** The retainer share of a total. At the booking policy's 50% the odd cent goes to the retainer, as it does everywhere else in the CRM. */
export function retainerCents(totalCents: number, retainerPercent: number = BOOKING_POLICY.retainerPercent): number {
  if (retainerPercent === BOOKING_POLICY.retainerPercent) return calculatePaymentScheduleCents(totalCents).retainer;
  return Math.min(totalCents, Math.ceil((totalCents * retainerPercent) / 100));
}

/** Retainer now, balance by the session: the booking policy's default. */
export function retainerSchedule(
  totalCents: number,
  dates: { retainerDue: string | null; balanceDue: string | null },
  retainerPercent: number = BOOKING_POLICY.retainerPercent,
): ScheduleLine[] {
  const retainer = retainerCents(totalCents, retainerPercent);
  const balance = totalCents - retainer;
  if (totalCents <= 0) return [];
  if (retainer <= 0 || balance <= 0) return fullPaymentSchedule(totalCents, dates.retainerDue);
  return [
    { kind: "retainer", label: RETAINER_LABEL, amount_cents: retainer, due_date: dates.retainerDue },
    { kind: "balance", label: BALANCE_LABEL, amount_cents: balance, due_date: dates.balanceDue },
  ];
}

export function fullPaymentSchedule(totalCents: number, dueDate: string | null): ScheduleLine[] {
  return totalCents > 0 ? [{ kind: "full", label: FULL_PAYMENT_LABEL, amount_cents: totalCents, due_date: dueDate }] : [];
}

/** `count` equal installments; the cents that do not divide evenly go to the first ones. */
export function evenInstallments(totalCents: number, count: number, dueDates: readonly (string | null)[] = []): ScheduleLine[] {
  if (totalCents <= 0 || count < 1) return [];
  const base = Math.floor(totalCents / count);
  const extra = totalCents - base * count;
  return Array.from({ length: count }, (_, index) => ({
    kind: "installment" as const,
    label: `Payment ${index + 1} of ${count}`,
    amount_cents: base + (index < extra ? 1 : 0),
    due_date: dueDates[index] ?? null,
  })).filter((line) => line.amount_cents > 0);
}

/** How far the schedule is from the total: positive when it asks for too much, negative for too little. */
export function scheduleDifferenceCents(schedule: readonly ScheduleLine[], totalCents: number): number {
  return sumCents(schedule) - totalCents;
}

/**
 * The same schedule, resized to a new total without touching what the
 * photographer set by hand on the earlier payments: the difference is taken
 * from, or added to, the last payment. Returns null when the last payment
 * cannot absorb it, so the caller rebuilds the schedule instead.
 */
export function rebalanceSchedule(schedule: readonly ScheduleLine[], totalCents: number): ScheduleLine[] | null {
  if (!schedule.length) return null;
  const last = schedule[schedule.length - 1];
  const adjusted = last.amount_cents - scheduleDifferenceCents(schedule, totalCents);
  if (adjusted <= 0) return null;
  return [...schedule.slice(0, -1), { ...last, amount_cents: adjusted }];
}

function paymentDay(paidAt: string): string {
  return pacificDay(paidAt);
}

/**
 * Spreads the payments received across the schedule, in order. `today` is
 * the studio's calendar date (YYYY-MM-DD): an installment is overdue when
 * its due date has passed and it is not fully paid.
 */
export function allocatePayments(schedule: readonly ScheduleLine[], payments: readonly ReceivedPayment[], today: string): InstallmentState[] {
  const queue = [...payments]
    .sort((a, b) => a.paid_at.localeCompare(b.paid_at))
    .map((payment) => ({ left: payment.amount_cents, day: paymentDay(payment.paid_at) }));
  let cursor = 0;

  return schedule.map((line, index) => {
    let paidCents = 0;
    let receivedOn: string | null = null;
    while (paidCents < line.amount_cents && cursor < queue.length) {
      const payment = queue[cursor];
      const take = Math.min(payment.left, line.amount_cents - paidCents);
      paidCents += take;
      payment.left -= take;
      if (paidCents === line.amount_cents) receivedOn = payment.day;
      if (payment.left === 0) cursor += 1;
    }
    const remainingCents = line.amount_cents - paidCents;
    const late = remainingCents > 0 && line.due_date !== null && line.due_date < today;
    const status: InstallmentStatus = remainingCents === 0 ? "paid" : late ? "overdue" : paidCents > 0 ? "partially_paid" : "unpaid";
    return { ...line, position: index + 1, paidCents, remainingCents, status, receivedOn };
  });
}

/** The payment the client should make next: the first installment with anything left on it. */
export function nextPaymentDue(installments: readonly InstallmentState[]): InstallmentState | null {
  return installments.find((line) => line.remainingCents > 0) ?? null;
}

export function scheduleTotalCents(schedule: readonly ScheduleLine[]): number {
  return sumCents(schedule);
}
