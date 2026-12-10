// Browser-side calls to the admin invoice routes. Every failure becomes an
// InvoiceApiError carrying the sentence the server answered with.

import type { InvoiceDetail, InvoiceMetrics, InvoiceSummary } from "@/lib/invoices/adminView";
import type { MatchablePayment } from "@/lib/paymentMatching";
import type {
  InvoiceEmailRow, InvoiceEventRow, InvoicePaymentReportRow, InvoicePaymentRow, InvoiceSaveInput, InvoiceSettings, RecordPaymentInput, ReportClosure,
} from "@/lib/invoices/types";

const BASE = "/api/admin/invoices";
const SETTINGS = "/api/admin/invoice-settings";

export interface InvoiceListResponse { invoices: InvoiceSummary[]; metrics: InvoiceMetrics; settingsProblems: string[]; today: string }
export interface InvoiceDetailResponse extends InvoiceDetail {
  events: InvoiceEventRow[];
  emails: InvoiceEmailRow[];
  unattached: InvoicePaymentRow[];
  /** What the client says they sent, newest first. Claims, not money. */
  reports: InvoicePaymentReportRow[];
  settingsProblems: string[];
  remindersEnabled: boolean;
  today: string;
}
export interface BookingOption { id: number; name: string; email: string; sessionType: string; dateInMind: string; createdAt: string; invoiceNumber: number | null }
export interface SettingsResponse { settings: InvoiceSettings; problems: string[] }
/** Whether the client's report behind a recorded payment was closed. Null when the payment did not come from a report. */
export type PaymentResponse =
  | { outcome: "recorded" | "already_recorded"; paymentId: number; paidCents: number; bookingUpdated: boolean; bookingFailed: string[]; report: ReportClosure }
  | { outcome: "possible_duplicate"; matches: MatchablePayment[] };

export type EmailKind = "invoice" | "reminder" | "receipt";
export interface EmailPreviewResponse { to: string; subject: string; message: string; html: string; problems: string[]; lastSentAt: string | null }
export type EmailSendResponse = { outcome: "sent" | "already_sent"; to: string } | { outcome: "confirm_resend"; lastSentAt: string; to: string };
export interface EmailSendInput { kind: EmailKind; idempotency_key: string; subject: string; message: string; confirm_resend: boolean }

export class InvoiceApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string | null, readonly body: unknown) {
    super(message);
    this.name = "InvoiceApiError";
  }
}

async function call<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method, cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json: unknown = await response.json().catch(() => null);
  if (response.ok) return json as T;
  const failure = (json ?? {}) as { error?: string; code?: string };
  throw new InvoiceApiError(failure.error ?? "The request failed. Nothing was changed.", response.status, failure.code ?? null, json);
}

export const invoicesApi = {
  list: () => call<InvoiceListResponse>(BASE),
  bookings: () => call<{ bookings: BookingOption[] }>(`${BASE}/bookings`),
  create: (inquiryId: number | null, allowSecond = false) => call<{ id: string; number: number }>(BASE, "POST", { inquiry_id: inquiryId, allow_second: allowSecond }),
  detail: (id: string) => call<InvoiceDetailResponse>(`${BASE}/${id}`),
  save: (id: string, input: InvoiceSaveInput) => call<InvoiceDetailResponse>(`${BASE}/${id}`, "PUT", input),
  recalculate: (id: string) => call<InvoiceDetailResponse>(`${BASE}/${id}`, "POST", {}),
  /** A new draft copied from this invoice; nothing is sent. */
  duplicate: (id: string) => call<{ id: string; number: number }>(`${BASE}/${id}/duplicate`, "POST", {}),
  remove: (id: string) => call<{ ok: true }>(`${BASE}/${id}`, "DELETE"),
  issue: (id: string) => call<{ ok: true }>(`${BASE}/${id}/status`, "POST", { action: "issue" }),
  voidInvoice: (id: string, reason: string) => call<{ ok: true }>(`${BASE}/${id}/status`, "POST", { action: "void", reason }),
  rotateLink: (id: string) => call<{ ok: true }>(`${BASE}/${id}/status`, "POST", { action: "rotate_link" }),
  /** A look-alike already in the ledger comes back as an answer to confirm, not an error. */
  recordPayment: (id: string, input: RecordPaymentInput, reportId: string | null = null) =>
    call<PaymentResponse>(`${BASE}/${id}/payments`, "POST", { action: "record", ...input, payment_report_id: reportId }),
  dismissReport: (id: string, reportId: string, note: string) => call<{ replayed: boolean }>(`${BASE}/${id}/payment-reports`, "POST", { action: "dismiss", report_id: reportId, note }),
  /** Closes a report against a payment already in the ledger. Adds no money. */
  linkReport: (id: string, reportId: string, paymentId: number) => call<{ replayed: boolean }>(`${BASE}/${id}/payment-reports`, "POST", { action: "link", report_id: reportId, payment_id: paymentId }),
  retryReportNotice: (id: string, reportId: string) => call<{ outcome: "sent" | "already_sent" }>(`${BASE}/${id}/payment-reports`, "POST", { action: "retry_notice", report_id: reportId }),
  reversePayment: (id: string, paymentId: number, reason: string) => call<{ bookingReverted: boolean }>(`${BASE}/${id}/payments`, "POST", { action: "reverse", payment_id: paymentId, reason }),
  attachPayment: (id: string, paymentId: number) => call<{ ok: true }>(`${BASE}/${id}/payments`, "POST", { action: "attach", payment_id: paymentId }),
  previewEmail: (id: string, kind: EmailKind, edits?: { subject: string; message: string }) =>
    call<EmailPreviewResponse>(`${BASE}/${id}/email`, "POST", { action: "preview", kind, ...(edits ?? {}) }),
  /** "This kind of email already went out" comes back as an answer to confirm, not an error. */
  sendEmail: (id: string, input: EmailSendInput) => call<EmailSendResponse>(`${BASE}/${id}/email`, "POST", { action: "send", ...input }),
  settings: () => call<SettingsResponse>(SETTINGS),
  saveSettings: (settings: InvoiceSettings) => call<SettingsResponse>(SETTINGS, "PUT", settings),
  exportUrl: `${BASE}/export`,
  pdfUrl: (id: string) => `${BASE}/${id}/pdf`,
};

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}
