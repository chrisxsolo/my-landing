// Server-only: the email that tells the photographer a client reported a
// payment, and the retry loop behind it.
//
// The email is a notice about a CLAIM. It says so in its subject and its
// body, carries the markers every payment detector uses to ignore it
// (lib/paymentReportNotice.ts), never includes the client's private invoice
// link, and is never addressed to or from the client.
//
// Delivery is at-least-once without duplicates: each attempt is claimed under
// a lease in the database, every attempt for one report uses the same provider
// idempotency key, and the whole retry schedule fits inside the 24 hours the
// provider remembers that key.

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import {
  PAYMENT_REPORT_NOTICE_HEADER, PAYMENT_REPORT_NOTICE_HEADER_VALUE, PAYMENT_REPORT_NOTICE_MARKER, PAYMENT_REPORT_NOTICE_SUBJECT,
} from "../paymentReportNotice";
import { INVOICES_TABLE, LEDGER_METHOD_FOR } from "./constants";
import { escapeHtml } from "./email";
import { clientEmailsAreLive } from "./emailSend";
import { throwInvoiceError } from "./errors";
import { formatCents } from "./money";
import { LIVE_ORIGIN } from "./origin";
import type { InvoicePaymentReportRow } from "./types";
import { assertNoticeRetryWindow, NoticeSnapshotHold, paymentReportNoticeSnapshot, preparePaymentReportNoticeAttempt } from "./paymentReportNoticeSnapshot";

export const NOTICE_MAX_ATTEMPTS = 6;
export const NOTICE_LEASE_SECONDS = 120;
/** The wait after attempt 1, 2, 3…: under nine hours in all, well inside the provider's 24-hour idempotency window. */
export const NOTICE_RETRY_SECONDS = [120, 600, 1800, 7200, 21_600] as const;
const WORKER_BATCH = 10;
const SEND_TIMEOUT_MS = 12_000;
const STUDIO_TIME_ZONE = "America/Los_Angeles";
const EMAIL = /^[^\s@<>,]+@[^\s@<>,]+\.[^\s@<>,]+$/;

export interface NoticeInvoice { id: string; invoice_number: number; client_name: string }
export interface NoticeEmail { subject: string; html: string; text: string; headers: Record<string, string> }
export interface NoticeMailConfig { apiKey: string; from: string; to: string[] }
export type NoticeSendResult = { ok: true; providerId: string | null } | { ok: false; error: string; retryable?: false };
/** Sends one notice. `idempotencyKey` is the same for every attempt on one report. */
export type NoticeSender = (email: NoticeEmail, idempotencyKey: string, config: NoticeMailConfig) => Promise<NoticeSendResult>;

export interface NoticeDeps {
  send?: NoticeSender;
  config?: () => NoticeMailConfig | null;
  live?: () => boolean;
}

export type NoticeOutcome = "sent" | "failed" | "not_claimed";

/** The server's own mail settings. The destination is never taken from a request. Null when anything is missing. */
export function noticeMailConfig(): NoticeMailConfig | null {
  const apiKey = (process.env.RESEND_API_KEY ?? "").trim();
  const from = (process.env.CONTACT_EMAIL_FROM ?? process.env.RESEND_FROM ?? "").trim();
  const to = (process.env.CONTACT_EMAIL_TO ?? "").split(",").map((entry) => entry.trim()).filter((entry) => EMAIL.test(entry));
  return apiKey && from && to.length ? { apiKey, from, to } : null;
}

/**
 * The provider drops a repeat of the same key, so one report is emailed once
 * while its 24-hour window is open. The words and all provider fields are
 * frozen before the first send, so later invoice edits keep the same key.
 */
export function noticeIdempotencyKey(reportId: string, text = ""): string {
  const stamp = createHash("sha256").update(text).digest("hex").slice(0, 12);
  return `invoice-payment-report/${reportId}/${stamp}`;
}

/** The invoice, opened in the admin. The photographer signs in to see it; it is not the client's link. */
export function adminInvoiceUrl(invoiceId: string): string {
  return `${LIVE_ORIGIN}/admin?tab=invoices&invoice=${encodeURIComponent(invoiceId)}`;
}

function reportedWhen(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: STUDIO_TIME_ZONE, month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
  }).format(new Date(iso));
}

const oneLine = (value: string) => value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ").trim();

function noticeFacts(report: InvoicePaymentReportRow, invoice: NoticeInvoice): [string, string][] {
  const rows: ([string, string] | null)[] = [
    ["Invoice", `#${invoice.invoice_number}`],
    ["Client", oneLine(invoice.client_name) || "No name on the invoice"],
    ["Amount the client says they sent", formatCents(report.amount_cents)],
    ["Method the client chose", LEDGER_METHOD_FOR[report.method]],
    ["Reported", reportedWhen(report.reported_at)],
    report.payer_name ? ["Name on the payment (client's words)", oneLine(report.payer_name)] : null,
    report.reference ? ["Reference (client's words)", oneLine(report.reference)] : null,
  ];
  return rows.filter((row): row is [string, string] => row !== null);
}

const NOT_A_RECEIPT = "This is the client's own report, not a receipt from a bank or a payment app. No money has been verified or recorded, and the invoice balance has not changed.";
const WHAT_TO_DO = "Check your Zelle or Venmo for the money first. If it arrived, open the invoice and choose Review payment to record it. If it did not, dismiss the report.";

/** The notice for one report. Everything a client typed is escaped; nothing here is the client's private link. */
export function buildPaymentReportNotice(report: InvoicePaymentReportRow, invoice: NoticeInvoice): NoticeEmail {
  const facts = noticeFacts(report, invoice);
  const url = adminInvoiceUrl(invoice.id);
  const marker = `${PAYMENT_REPORT_NOTICE_MARKER} · ${report.id}`;
  const rows = facts.map(([label, value]) => (
    `<tr><td style="padding:8px 12px 8px 0;font-size:13px;color:#7a736b;border-top:1px solid #ece7e0;vertical-align:top;">${escapeHtml(label)}</td>`
    + `<td style="padding:8px 0;font-size:14px;color:#1a1719;font-weight:600;border-top:1px solid #ece7e0;">${escapeHtml(value)}</td></tr>`
  )).join("");
  const html = `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#f4f1ec;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e6e0d7;border-radius:16px;padding:28px 32px;">
<p style="margin:0;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#b3473d;font-weight:700;">Unverified client report</p>
<h1 style="margin:8px 0 6px;font-size:20px;line-height:1.3;color:#1a1719;">${escapeHtml(PAYMENT_REPORT_NOTICE_SUBJECT)}</h1>
<p style="margin:0 0 16px;font-size:11px;color:#a39a8c;">${escapeHtml(marker)}</p>
<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#2b2724;">${escapeHtml(NOT_A_RECEIPT)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
<p style="margin:20px 0;font-size:14px;line-height:1.6;color:#2b2724;">${escapeHtml(WHAT_TO_DO)}</p>
<a href="${escapeHtml(url)}" style="display:inline-block;background:#1a1719;color:#faf8f3;font-size:14px;font-weight:700;text-decoration:none;padding:12px 26px;border-radius:999px;">Open the invoice in admin</a>
</div></body></html>`;
  const text = [
    PAYMENT_REPORT_NOTICE_SUBJECT, marker, "", NOT_A_RECEIPT, "",
    ...facts.map(([label, value]) => `${label}: ${value}`), "", WHAT_TO_DO, "", `Open the invoice in admin: ${url}`,
  ].join("\n");
  return {
    subject: `${PAYMENT_REPORT_NOTICE_SUBJECT} · Invoice #${invoice.invoice_number}`,
    html, text, headers: { [PAYMENT_REPORT_NOTICE_HEADER]: PAYMENT_REPORT_NOTICE_HEADER_VALUE },
  };
}

function timeout(ms: number): Promise<NoticeSendResult> {
  return new Promise((resolve) => setTimeout(() => resolve({ ok: false, error: "The email provider did not answer in time." }), ms));
}

/** One send through Resend. A slow answer counts as a failure; the retry reuses the same idempotency key, so it cannot double-send. */
export const sendWithResend: NoticeSender = async (email, idempotencyKey, config) => {
  const attempt = async (): Promise<NoticeSendResult> => {
    try {
      const { data, error } = await new Resend(config.apiKey).emails.send(
        { from: config.from, to: config.to, subject: email.subject, html: email.html, text: email.text, headers: email.headers },
        { idempotencyKey },
      );
      if (error) return { ok: false, error: `${error.name}: ${error.message}` };
      return { ok: true, providerId: data?.id ?? null };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "The email provider could not be reached." };
    }
  };
  return Promise.race([attempt(), timeout(SEND_TIMEOUT_MS)]);
};

async function loadNoticeInvoice(db: SupabaseClient, invoiceId: string): Promise<NoticeInvoice | null> {
  const { data, error } = await db.from(INVOICES_TABLE).select("id,invoice_number,client_name").eq("id", invoiceId).maybeSingle<NoticeInvoice>();
  if (error) throwInvoiceError("load invoice for a payment report notice", error);
  return data;
}

async function attemptSend(db: SupabaseClient, report: InvoicePaymentReportRow, deps: NoticeDeps): Promise<NoticeSendResult> {
  const prepared = await preparePaymentReportNoticeAttempt(db, report);
  if (!(deps.live ?? clientEmailsAreLive)()) return { ok: false, error: "This is not the live site, so no notice was emailed. The report is saved." };
  const config = (deps.config ?? noticeMailConfig)();
  if (!config) return { ok: false, error: "Email is not set up on the server (RESEND_API_KEY, CONTACT_EMAIL_TO, CONTACT_EMAIL_FROM). The report is saved." };
  const snapshot = await paymentReportNoticeSnapshot(db, prepared, async () => {
    const invoice = await loadNoticeInvoice(db, report.invoice_id);
    if (!invoice) throw new Error("The invoice for this report could not be found.");
    return { ...buildPaymentReportNotice(report, invoice), from: config.from, to: config.to };
  });
  assertNoticeRetryWindow(snapshot);
  const { subject, html, text, headers, from, to } = snapshot;
  return (deps.send ?? sendWithResend)(
    { subject, html, text, headers }, noticeIdempotencyKey(report.id, text), { apiKey: config.apiKey, from, to },
  );
}

/** Sends the notice for a report this caller has already claimed, then settles the attempt either way. */
async function deliverClaimed(db: SupabaseClient, report: InvoicePaymentReportRow, deps: NoticeDeps): Promise<NoticeOutcome> {
  const result = await attemptSend(db, report, deps).catch((error: unknown): NoticeSendResult => (
    { ok: false, error: error instanceof Error ? error.message : "The notice could not be prepared.",
      ...(error instanceof NoticeSnapshotHold ? { retryable: false as const } : {}) }
  ));
  const retryIndex = Math.min(report.notification_attempts, NOTICE_RETRY_SECONDS.length) - 1;
  const { error } = await db.rpc("complete_invoice_payment_report_notification", {
    p_report_id: report.id, p_attempt: report.notification_attempts, p_ok: result.ok,
    p_provider_id: result.ok ? result.providerId : null, p_error: result.ok ? null : result.error,
    p_retry_seconds: NOTICE_RETRY_SECONDS[Math.max(retryIndex, 0)],
    p_max_attempts: !result.ok && result.retryable === false ? report.notification_attempts : NOTICE_MAX_ATTEMPTS,
  });
  // Left unsettled, the lease runs out and the next tick tries again with the same idempotency key.
  if (error) console.error("[invoices] could not settle a payment report notice:", error.message);
  if (!result.ok) console.error("[invoices] payment report notice was not sent:", result.error);
  return result.ok ? "sent" : "failed";
}

async function claim(db: SupabaseClient, reportId: string | null, limit: number, force: boolean): Promise<InvoicePaymentReportRow[]> {
  const { data, error } = await db.rpc("claim_invoice_payment_report_notifications", {
    p_report_id: reportId, p_limit: limit, p_lease_seconds: NOTICE_LEASE_SECONDS, p_max_attempts: NOTICE_MAX_ATTEMPTS, p_force: force,
  });
  if (error) throwInvoiceError("claim payment report notice", error);
  return (data ?? []) as InvoicePaymentReportRow[];
}

/**
 * Sends the notice for one report, if it is this caller's to send. `force` is
 * the photographer's Retry: it ignores the back-off and the attempt limit, but
 * never re-sends a notice that already went out.
 */
export async function deliverPaymentReportNotice(db: SupabaseClient, reportId: string, options: { force?: boolean } = {}, deps: NoticeDeps = {}): Promise<NoticeOutcome> {
  const [report] = await claim(db, reportId, 1, options.force ?? false);
  return report ? deliverClaimed(db, report, deps) : "not_claimed";
}

export interface NoticeWorkerSummary { claimed: number; sent: number; failed: number }

/** One tick of the retry worker: every notice that is due, a few at a time. */
export async function runPaymentReportNoticeWorker(db: SupabaseClient, deps: NoticeDeps = {}): Promise<NoticeWorkerSummary> {
  const due = await claim(db, null, WORKER_BATCH, false);
  const outcomes = await Promise.all(due.map((report) => deliverClaimed(db, report, deps)));
  return { claimed: due.length, sent: outcomes.filter((outcome) => outcome === "sent").length, failed: outcomes.filter((outcome) => outcome === "failed").length };
}
