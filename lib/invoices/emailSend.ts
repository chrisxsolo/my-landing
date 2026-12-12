// Server-only: sending an invoice email through the photographer's own
// Gmail. Nothing is sent without an explicit request carrying a one-time
// key: the key is written to invoice_emails before Gmail is called, so the
// same request can never send twice, and a second email of the same kind
// needs the photographer to say so.

import type { SupabaseClient } from "@supabase/supabase-js";
import { getValidTokens, type GmailTokens } from "../gmailTokens";
import { isPracticeInbox } from "../practice/constants";
import { practiceRecipientError } from "../practice/inbox";
import type { KnownPlace } from "../locations/places";
import { checkOf, standingOf } from "./adminView";
import { invoiceLinkUrl } from "./clientLink";
import { INVOICE_EMAILS_TABLE } from "./constants";
import { buildInvoiceDocument } from "./document";
import { buildInvoiceEmail, invoiceEmailDraft, type InvoiceEmail, type InvoiceEmailKind } from "./email";
import { InvoiceError } from "./errors";
import { rawMimeMessage } from "./mime";
import { loadInvoiceSettings, paymentSettingsProblems } from "./settings";
import { issueInvoice, loadInvoiceEmails, loadInvoiceRecord, logInvoiceEvent } from "./store";
import type { InvoiceEmailRow, InvoiceRecord, InvoiceSettings } from "./types";
import { bookingPath } from "../bookingJourney/access";

/** A provider response that explicitly rejected the send (safe to retry). */
export class GmailSendRejectedError extends Error {}

const GMAIL_SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const UNIQUE_VIOLATION = "23505";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface EmailContext {
  db: SupabaseClient;
  today: string;
  /** Where client links point: the live site, or this preview's own origin. */
  origin: string;
  places?: readonly KnownPlace[];
  /** Replaced in tests. */
  gmail?: { tokens: () => Promise<GmailTokens | null>; fetch: typeof fetch };
}

export interface SendEmailInput {
  /** Server-only review guard, run against the exact composed email before transport. */
  before_delivery?: (email: InvoiceEmail) => Promise<void>;
  kind: InvoiceEmailKind;
  idempotency_key: string;
  subject: string;
  message: string;
  /** Set once the photographer has been told this kind of email already went out. */
  confirm_resend: boolean;
}

export type SendEmailResult =
  | { outcome: "sent" | "already_sent"; to: string }
  | { outcome: "confirm_resend"; lastSentAt: string; to: string };

export interface EmailPreview {
  email: InvoiceEmail;
  /** Why this email cannot be sent as things stand; empty when it can. */
  problems: string[];
  /** When this kind of email last went out for this invoice. */
  lastSentAt: string | null;
}

/** Client emails leave only from the live site. Anywhere else an email can go to the photographer's own address and nowhere else. */
export function clientEmailsAreLive(): boolean {
  return process.env.VERCEL_ENV === "production" || process.env.INVOICE_EMAILS_LIVE === "true";
}

function kindProblems(record: InvoiceRecord, kind: InvoiceEmailKind, settings: InvoiceSettings, context: EmailContext): string[] {
  const { invoice } = record;
  const standing = standingOf(record, context.today);
  if (invoice.status === "void") return ["A void invoice cannot be emailed."];
  // A practice invoice shows placeholder payment details, so it does not wait for the real ones.
  const payment = invoice.is_practice ? [] : paymentSettingsProblems(settings);
  if (kind === "invoice") return invoice.status === "draft" ? [...checkOf(record, context.today, context.places).blockers, ...payment] : [];
  if (invoice.status !== "sent") return ["Send the invoice before sending anything else about it."];
  if (kind === "receipt") return standing.paidCents > 0 ? [] : ["No payment has been recorded on this invoice yet."];
  if (!settings.reminders_enabled) return ["Payment reminders are turned off in Payment settings."];
  // The client's page tells them not to pay until the schedule is fixed; a reminder would say the opposite.
  if (standing.settlement === "schedule_missing") return ["This invoice has no payment schedule that covers its balance. Fix the schedule before sending a reminder."];
  return standing.outstandingCents > 0 ? [] : ["Nothing is owed on this invoice."];
}

function sendProblems(record: InvoiceRecord, kind: InvoiceEmailKind, settings: InvoiceSettings, context: EmailContext): string[] {
  const address = EMAIL.test(record.invoice.client_email.trim()) ? [] : ["The invoice has no usable client email address."];
  return [...new Set([...address, ...kindProblems(record, kind, settings, context)])];
}

const lastSent = (emails: readonly InvoiceEmailRow[], kind: InvoiceEmailKind) => emails.find((email) => email.kind === kind && email.status === "sent")?.sent_at ?? null;

function composed(record: InvoiceRecord, settings: InvoiceSettings, context: EmailContext, kind: InvoiceEmailKind, edits?: { subject: string; message: string }): InvoiceEmail {
  const doc = buildInvoiceDocument(record, settings, context.today);
  const draft = { ...invoiceEmailDraft(doc, kind), ...(edits ?? {}) };
  return buildInvoiceEmail(doc, draft, record.invoice.client_email.trim(), invoiceLinkUrl(record.invoice, context.origin),
    !record.invoice.is_practice && kind !== "reminder" ? `${context.origin}${bookingPath(record.invoice)}` : undefined);
}

/** The email as it would go out, with anything that stops it. Sends nothing. */
export async function previewInvoiceEmail(context: EmailContext, record: InvoiceRecord, kind: InvoiceEmailKind, edits?: { subject: string; message: string }): Promise<EmailPreview> {
  const [settings, emails] = await Promise.all([loadInvoiceSettings(context.db), loadInvoiceEmails(context.db, record.invoice.id)]);
  return { email: composed(record, settings, context, kind, edits), problems: sendProblems(record, kind, settings, context), lastSentAt: lastSent(emails, kind) };
}

type Claim = { state: "claimed"; rowId: string } | { state: "already_sent" };

/** Reserves the key. A key that already sent is reported, one mid-send is refused, one that failed may try again. */
async function claimSend(db: SupabaseClient, record: InvoiceRecord, input: SendEmailInput, to: string): Promise<Claim> {
  const row = { invoice_id: record.invoice.id, kind: input.kind, idempotency_key: input.idempotency_key, to_email: to, subject: input.subject, status: "sending" };
  const inserted = await db.from(INVOICE_EMAILS_TABLE).insert(row).select("id").single();
  if (!inserted.error) return { state: "claimed", rowId: inserted.data.id as string };
  if (inserted.error.code !== UNIQUE_VIOLATION) throw new InvoiceError("invoice_email_failed", 500, "The email could not be queued. Nothing was sent.");

  const retried = await db.from(INVOICE_EMAILS_TABLE).update({ status: "sending", error: null, to_email: to, subject: input.subject })
    .eq("idempotency_key", input.idempotency_key).eq("invoice_id", record.invoice.id).eq("status", "failed").select("id");
  if (retried.data?.length) return { state: "claimed", rowId: retried.data[0].id as string };
  const existing = await db.from(INVOICE_EMAILS_TABLE).select("status").eq("idempotency_key", input.idempotency_key).maybeSingle();
  if (existing.data?.status === "sent") return { state: "already_sent" };
  throw new InvoiceError("invoice_email_in_progress", 409, "This email was already started and did not finish. Check your Gmail Sent folder before trying again.");
}

/**
 * Sends one composed email from the photographer's Gmail and returns Gmail's
 * message id. Shared with contract emails. This is the only place a document
 * email leaves from, so a practice email addressed to anyone but the sending
 * account itself is stopped here even if an earlier check was skipped.
 */
export async function deliverThroughGmail(context: Pick<EmailContext, "gmail">, tokens: GmailTokens, email: Pick<InvoiceEmail, "to" | "subject" | "html" | "text">, fromName: string, practice = false, messageId?: string): Promise<string> {
  if (practice && !isPracticeInbox(email.to, tokens.email)) throw practiceRecipientError(tokens.email);
  const send = context.gmail?.fetch ?? fetch;
  const response = await send(GMAIL_SEND_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokens.access_token}`, "Content-Type": "application/json" },
    ...(messageId ? { signal:AbortSignal.timeout(20000) } : {}),
    body: JSON.stringify({ raw: rawMimeMessage({ messageId, fromName, fromEmail: tokens.email, to: email.to, subject: email.subject, html: email.html, text: email.text }) }),
  });
  const body = await response.json().catch(() => ({})) as { id?: string; error?: { message?: string } };
  if (messageId && (response.status >= 500 || response.status === 408 || (response.ok && !body.id))) throw new Error("Gmail acceptance unknown");
  if (!response.ok) throw new GmailSendRejectedError(body.error?.message ?? `Gmail answered ${response.status}`);
  return body.id ?? "";
}

async function finishSend(db: SupabaseClient, record: InvoiceRecord, rowId: string, kind: InvoiceEmailKind, to: string, outcome: { messageId: string } | { error: string }): Promise<void> {
  const sent = "messageId" in outcome;
  const update = sent
    ? { status: "sent", gmail_message_id: outcome.messageId, sent_at: new Date().toISOString(), error: null }
    : { status: "failed", error: outcome.error.slice(0, 300) };
  const { error } = await db.from(INVOICE_EMAILS_TABLE).update(update).eq("id", rowId);
  if (error) console.error("[invoices] could not record the email outcome:", error.message);
  await logInvoiceEvent(db, record.invoice.id, sent ? "email_sent" : "email_failed", { kind, to });
}

/** Gmail has no send idempotency key: an unanswered request must stay claimed. */
async function holdUnknownDelivery(db: SupabaseClient, record: InvoiceRecord, rowId: string, kind: InvoiceEmailKind, to: string): Promise<never> {
  const message = "Delivery outcome unknown. Check Gmail Sent before retrying.";
  const { error } = await db.from(INVOICE_EMAILS_TABLE).update({ error: message }).eq("id", rowId);
  if (error) console.error("[invoices] could not record uncertain delivery:", error.message);
  await logInvoiceEvent(db, record.invoice.id, "email_delivery_unknown", { kind, to });
  throw new InvoiceError("invoice_email_delivery_unknown", 502, message);
}

/**
 * The photographer's Gmail tokens, refused when Gmail is not connected or
 * when this is not the live site and `to` is not their own address. A
 * practice document is held to that same rule everywhere, the live site
 * included: it goes to the sending account itself or it does not go.
 */
export async function gmailTokensFor(context: Pick<EmailContext, "gmail">, to: string, practice = false): Promise<GmailTokens> {
  const tokens = await (context.gmail?.tokens ?? getValidTokens)();
  if (!tokens) throw new InvoiceError("invoice_email_no_gmail", 409, "Gmail is not connected. Connect it from Inquiries, then send again. Nothing was sent.");
  if (practice && !isPracticeInbox(to, tokens.email)) throw practiceRecipientError(tokens.email);
  if (!clientEmailsAreLive() && to.toLowerCase() !== tokens.email.toLowerCase()) {
    throw new InvoiceError("invoice_email_not_live", 403, `This is not the live site, so it only emails your own address (${tokens.email}). Nothing was sent.`);
  }
  return tokens;
}

/**
 * Sends one email about an invoice. Sending the invoice itself issues a
 * draft first, so the link in the email opens.
 */
export async function sendInvoiceEmail(context: EmailContext, record: InvoiceRecord, input: SendEmailInput): Promise<SendEmailResult> {
  const { db } = context;
  const [settings, emails] = await Promise.all([loadInvoiceSettings(db), loadInvoiceEmails(db, record.invoice.id)]);
  const to = record.invoice.client_email.trim();
  const problems = sendProblems(record, input.kind, settings, context);
  if (problems.length) throw new InvoiceError("invoice_blocked", 400, problems[0]);

  if (emails.some((email) => email.idempotency_key === input.idempotency_key && email.status === "sent")) return { outcome: "already_sent", to };
  const previous = lastSent(emails, input.kind);
  if (previous && !input.confirm_resend) return { outcome: "confirm_resend", lastSentAt: previous, to };

  const practice = record.invoice.is_practice === true;
  const tokens = await gmailTokensFor(context, to, practice);
  const claim = await claimSend(db, record, input, to);
  if (claim.state === "already_sent") return { outcome: "already_sent", to };

  let deliveryStarted = false;
  let delivered = false;
  try {
    if (record.invoice.status === "draft") await issueInvoice(db, record.invoice.id);
    const current = (await loadInvoiceRecord(db, record.invoice.id)) ?? record;
    const email = composed(current, settings, context, input.kind, { subject: input.subject, message: input.message });
    await input.before_delivery?.(email);
    deliveryStarted = true;
    const messageId = await deliverThroughGmail(context, tokens, email, settings.business_name, practice);
    delivered = true;
    await finishSend(db, record, claim.rowId, input.kind, to, { messageId });
    return { outcome: "sent", to };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    if (delivered) throw error;
    if (deliveryStarted && !(error instanceof GmailSendRejectedError)) {
      return holdUnknownDelivery(db, record, claim.rowId, input.kind, to);
    }
    await finishSend(db, record, claim.rowId, input.kind, to, { error: reason });
    if (error instanceof InvoiceError) throw error;
    throw new InvoiceError("invoice_email_failed", 502, `The email was not sent: ${reason}`);
  }
}
