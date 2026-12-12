import { dateForDisplay, pacificMidnight, pacificParts, PT } from "./pacific.ts";

export type RevenuePeriod = "all" | "thisMonth" | "lastMonth" | "thisYear";

export type PaymentPeriod = {
  start: Date | null;
  end: Date | null;
  label: string;
};

export type PaymentPeriodRow = {
  paid_at?: string | null;
  session_date?: string | null;
  status?: string | null;
  source?: string | null;
  note?: string | null;
  amount?: string | null;
  amount_cents?: number | null;
};

function parsePaymentDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = dateForDisplay(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parsePaymentCents(amount: string | null | undefined): number {
  if (!amount) return 0;
  const match = amount.match(/[\d,]+(?:\.\d{1,2})?/);
  if (!match) return 0;
  return Math.round(parseFloat(match[0].replace(/,/g, "")) * 100);
}

export function buildMonthPeriod(year: number, month: number): PaymentPeriod {
  const start = pacificMidnight(year, month);
  const end = new Date(pacificMidnight(year, month + 1).getTime() - 1);

  return {
    start,
    end,
    label: start.toLocaleDateString("en-US", { timeZone: PT, month: "long", year: "numeric" }),
  };
}

export function buildRelativePeriod(period: RevenuePeriod, now = new Date()): PaymentPeriod {
  if (period === "all") return { start: null, end: null, label: "All Time" };
  const { year, month } = pacificParts(now);
  if (period === "thisMonth") return buildMonthPeriod(year, month);
  if (period === "lastMonth") return buildMonthPeriod(year, month - 1);

  return {
    start: pacificMidnight(year, 0),
    end: new Date(pacificMidnight(year + 1, 0).getTime() - 1),
    label: `${year}`,
  };
}

export function paymentMatchesPeriod(payment: PaymentPeriodRow, period: PaymentPeriod): boolean {
  const timestamp = payment.paid_at ?? payment.session_date;
  const paidDate = parsePaymentDate(timestamp);
  if (!paidDate) return period.start === null && period.end === null;
  if (period.start && paidDate < period.start) return false;
  if (period.end && paidDate > period.end) return false;
  return true;
}

export function filterPaymentsByPeriod<T extends PaymentPeriodRow>(
  payments: T[],
  period: PaymentPeriod,
): T[] {
  return payments.filter((payment) => payment.status === "active" && paymentMatchesPeriod(payment, period));
}

export function isConfirmedRevenuePayment(payment: PaymentPeriodRow): boolean {
  if (payment.status !== "active") return false;
  const cents = payment.amount_cents ?? parsePaymentCents(payment.amount);
  if (cents <= 0) return false;
  const note = payment.note?.toLowerCase() ?? "";
  return !(payment.source === "auto" && note.includes("auto-recorded"));
}

export function filterRevenuePayments<T extends PaymentPeriodRow>(payments: T[]): T[] {
  return payments.filter(isConfirmedRevenuePayment);
}
