// The emails an invoice can send: the invoice itself, a payment reminder and
// a payment receipt. Pure: this builds the subject, the default message and
// the HTML from the same InvoiceDocument as the page and the PDF. Nothing
// here sends anything.

import { C } from "../colors";
import { documentEmailShell, emailButton, emailParagraphs, escapeHtml } from "../clientDocumentEmail";
export { escapeHtml } from "../clientDocumentEmail";
import { formatLongDate, type InvoiceDocument } from "./document";
import { PRACTICE_NOTICE, practiceSubject } from "../practice/constants";
import { formatCents } from "./money";

export const INVOICE_EMAIL_KINDS = ["invoice", "reminder", "receipt"] as const;
export type InvoiceEmailKind = (typeof INVOICE_EMAIL_KINDS)[number];

export interface InvoiceEmailDraft {
  kind: InvoiceEmailKind;
  subject: string;
  /** The opening paragraphs, plain text, for the photographer to edit. */
  message: string;
}

export interface InvoiceEmail extends InvoiceEmailDraft {
  to: string;
  html: string;
  text: string;
}

function dueLine(doc: InvoiceDocument): string {
  if (!doc.next) return "";
  return doc.next.dueDate ? `${formatCents(doc.next.amountCents)} is due by ${formatLongDate(doc.next.dueDate)}.` : `${formatCents(doc.next.amountCents)} is due.`;
}

/** A receipt says "paid in full" only for a real total that has all been received. */
function receiptStanding(doc: InvoiceDocument): string {
  if (doc.outstandingCents > 0) return `Paid so far: ${formatCents(doc.paidCents)}. Remaining: ${formatCents(doc.outstandingCents)}.`;
  return doc.settlement === "settled" ? "Your invoice is paid in full." : "Nothing more is owed on this invoice.";
}

/** " for your graduation session", or nothing. A service already called a session is not given the word twice. */
export function sessionPhrase(service: string): string {
  const named = service.trim().toLowerCase();
  if (!named) return "";
  return ` for your ${/\bsession$/.test(named) ? named : `${named} session`}`;
}

const DEFAULT_MESSAGES: Record<InvoiceEmailKind, (doc: InvoiceDocument) => string> = {
  invoice: (doc) => [
    `Hi ${doc.client.firstName || "there"},`,
    `Here is your invoice from ${doc.business.name}${sessionPhrase(doc.session.service)}. ${dueLine(doc)}`.trim(),
    "You can view the full invoice and how to pay using the button below.",
  ].join("\n\n"),
  reminder: (doc) => [
    `Hi ${doc.client.firstName || "there"},`,
    `A friendly reminder about invoice #${doc.number}. ${dueLine(doc)}`.trim(),
    "If you have already sent it, thank you. It will show as paid once I have confirmed it.",
  ].join("\n\n"),
  receipt: (doc) => [
    `Hi ${doc.client.firstName || "there"},`,
    `Thank you! I have received your payment on invoice #${doc.number}. ${receiptStanding(doc)}`,
  ].join("\n\n"),
};

const SUBJECTS: Record<InvoiceEmailKind, (doc: InvoiceDocument) => string> = {
  invoice: (doc) => `Invoice #${doc.number} from ${doc.business.name}`,
  reminder: (doc) => `Reminder: invoice #${doc.number} from ${doc.business.name}`,
  receipt: (doc) => `Payment received for invoice #${doc.number}`,
};

export function invoiceEmailDraft(doc: InvoiceDocument, kind: InvoiceEmailKind): InvoiceEmailDraft {
  const subject = SUBJECTS[kind](doc);
  return { kind, subject: doc.practice ? practiceSubject(subject) : subject, message: DEFAULT_MESSAGES[kind](doc) };
}

/** The banner a practice email carries above everything else. Shared with contract emails. */
export function practiceBannerRow(practice: boolean): string {
  return practice
    ? `<tr><td style="background:${C.document.accentBg};padding:12px 32px;border-bottom:1px solid ${C.document.accentBorder};"><p style="margin:0;font-size:13px;line-height:1.5;font-weight:700;color:${C.document.accent};">${escapeHtml(PRACTICE_NOTICE)}</p></td></tr>`
    : "";
}

function summaryRows(doc: InvoiceDocument): [string, string][] {
  const session = [formatLongDate(doc.session.date), doc.session.location].filter(Boolean).join(" · ");
  const rows: ([string, string] | null)[] = [
    ["Invoice", `#${doc.number}`],
    session ? ["Session", session] : null,
    ["Total", formatCents(doc.totalCents)],
    doc.paidCents > 0 ? ["Paid", formatCents(doc.paidCents)] : null,
    doc.next ? [doc.next.label, `${formatCents(doc.next.amountCents)}${doc.next.dueDate ? ` · due ${formatLongDate(doc.next.dueDate)}` : ""}`] : ["Balance", formatCents(doc.outstandingCents)],
  ];
  return rows.filter((row): row is [string, string] => row !== null);
}

function htmlBody(doc: InvoiceDocument, draft: InvoiceEmailDraft, linkUrl: string): string {
  const due = doc.next ? dueLine(doc) : doc.settlement === "void" ? "Cancelled — nothing is owed." : receiptStanding(doc);
  const summary = `Invoice #${doc.number}<br><strong style="font-size:22px;">${escapeHtml(formatCents(doc.totalCents))}</strong><br>${escapeHtml(due)}`;
  const inner = `<tr><td style="padding:0 30px;">${emailParagraphs(draft.message)}</td></tr>${emailButton("View invoice", linkUrl)}`;
  const contact = doc.business.contactEmail ? `Questions? Reply to this email or write to ${doc.business.contactEmail}.` : "Questions? Reply to this email.";
  return documentEmailShell(doc.business.name, summary, inner, contact, practiceBannerRow(doc.practice));
}

function textBody(doc: InvoiceDocument, draft: InvoiceEmailDraft, linkUrl: string): string {
  const summary = summaryRows(doc).map(([label, value]) => `${label}: ${value}`).join("\n");
  return `${doc.practice ? `${PRACTICE_NOTICE}\n\n` : ""}${draft.message.trim()}\n\n${summary}\n\nView invoice: ${linkUrl}\n\n${doc.business.name}`;
}

/** The finished email. `linkUrl` is the client's private invoice link. */
export function buildInvoiceEmail(doc: InvoiceDocument, draft: InvoiceEmailDraft, to: string, linkUrl: string, bookingUrl?: string): InvoiceEmail {
  // The practice tag is put back even when the photographer edited it out of the subject.
  const subject = doc.practice ? practiceSubject(draft.subject) : draft.subject;
  const html = htmlBody(doc, draft, linkUrl);
  const text = textBody(doc, draft, linkUrl);
  return { ...draft, subject, to,
    html: bookingUrl ? html.replace(emailButton("View invoice", linkUrl), `${emailButton("Open your session", bookingUrl)}${emailButton("View invoice", linkUrl)}`) : html,
    text: bookingUrl ? `${text}\n\nBooking, agreement and preparation: ${bookingUrl}` : text };
}
