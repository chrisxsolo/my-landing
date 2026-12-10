// What the "I've sent my payment" flow needs that is not React: checking the
// amount a client typed, and the one request that files a report. Kept apart
// so both can be tested without a browser.

import type { ClientPaymentMethod } from "@/lib/invoices/constants";
import { formatCents, parseMoneyToCents } from "@/lib/invoices/money";
import type { PublicPaymentReports } from "@/lib/invoices/paymentReports";

/** Why the pay and report actions are switched off, or "live" when they are on. */
export type PayMode = "live" | "draft_preview" | "photographer_preview" | "reports_off" | "practice";

/** A practice invoice: placeholder details, no payment link, and no report to file. */
export const PRACTICE_PAY_INTRO = "This is a practice invoice, so the details below are placeholders. Do not send money.";
export const PRACTICE_PAY_AFTER = "A real invoice lets the client report a payment here. A practice invoice takes no reports: record a practice payment from the invoice in the admin instead.";

export const PAY_MODE_NOTES: Record<Exclude<PayMode, "live" | "reports_off" | "practice">, string> = {
  draft_preview: "Draft preview. Payment links and reporting are off until this invoice is issued.",
  photographer_preview: "Photographer preview. Payment links and reporting are off while you are signed in; open the client link in a private window to test them.",
};

export interface ReportRequest {
  idempotency_key: string;
  method: ClientPaymentMethod;
  amount: string;
  payer_name: string;
  reference: string;
  separate_transfer: boolean;
}

export type ReportOutcome = "created" | "replayed" | "duplicate_pending";

export type ReportResult =
  | { ok: true; outcome: ReportOutcome; reports: PublicPaymentReports }
  /** `retryable`: the outcome is unknown and the same request may be sent again as it is. Otherwise the report was definitely not saved. */
  | { ok: false; message: string; retryable: boolean };

const TEXT_LIMIT = 120;
const UNSURE = "We could not confirm that your report was saved. Check your connection and try again: sending it twice will not report it twice.";

/** What is wrong with the amount a client typed, in words; null when it can be sent. */
export function reportAmountProblem(text: string, outstandingCents: number): string | null {
  const cents = parseMoneyToCents(text);
  if (cents === null) return "Enter the amount you sent in dollars and cents, like 250.00.";
  if (cents <= 0) return "Enter the amount you sent.";
  if (cents > outstandingCents) return `That is more than the ${formatCents(outstandingCents)} balance. If you paid extra, contact the studio instead.`;
  return null;
}

export function reportTextProblem(value: string): string | null {
  return value.trim().length > TEXT_LIMIT ? `Keep this under ${TEXT_LIMIT} characters.` : null;
}

/** "250.00" for a field a person can edit. */
export function centsToAmountText(cents: number): string {
  return (cents / 100).toFixed(2);
}

function isReports(value: unknown): value is PublicPaymentReports {
  return typeof value === "object" && value !== null && Array.isArray((value as PublicPaymentReports).pending);
}

/**
 * Files one report. Anything that leaves the outcome unknown (no network, a
 * dropped answer, a server fault) comes back as retryable, and the caller
 * sends the same idempotency key again.
 */
export async function sendPaymentReport(token: string, request: ReportRequest): Promise<ReportResult> {
  let response: Response;
  try {
    response = await fetch(`/api/invoice/${token}/payment-reports`, {
      method: "POST", cache: "no-store", credentials: "same-origin", referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(request),
    });
  } catch {
    return { ok: false, message: UNSURE, retryable: true };
  }
  const body = (await response.json().catch(() => null)) as { outcome?: ReportOutcome; reports?: unknown; error?: string } | null;
  if (response.ok && body?.outcome && isReports(body.reports)) return { ok: true, outcome: body.outcome, reports: body.reports };
  if (response.ok || response.status >= 500) return { ok: false, message: UNSURE, retryable: true };
  if (response.status === 404) return { ok: false, message: "This invoice link is no longer current. Use the newest link you were sent, or contact the studio.", retryable: false };
  // Any other refusal is a definite "not saved", including "too many": the server's words say what to do next.
  return { ok: false, message: body?.error ?? "Your report could not be saved. Try again.", retryable: false };
}
