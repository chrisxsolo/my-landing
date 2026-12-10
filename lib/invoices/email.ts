// The emails an invoice can send: the invoice itself, a payment reminder and
// a payment receipt. Pure: this builds the subject, the default message and
// the HTML from the same InvoiceDocument as the page and the PDF. Nothing
// here sends anything.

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

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ESCAPES[char]);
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
    ? `<tr><td style="background:#fff4dc;padding:12px 32px;border-bottom:1px solid #f0d9a8;"><p style="margin:0;font-size:13px;line-height:1.5;font-weight:700;color:#7a4b00;">${escapeHtml(PRACTICE_NOTICE)}</p></td></tr>`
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

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";

function htmlBody(doc: InvoiceDocument, draft: InvoiceEmailDraft, linkUrl: string): string {
  const paragraphs = draft.message.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean)
    .map((part) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#2b2724;">${escapeHtml(part).replace(/\n/g, "<br>")}</p>`).join("");
  const rows = summaryRows(doc).map(([label, value]) => (
    `<tr><td style="padding:8px 0;font-size:13px;color:#7a736b;border-top:1px solid #ece7e0;">${escapeHtml(label)}</td>`
    + `<td align="right" style="padding:8px 0;font-size:14px;color:#1a1719;font-weight:600;border-top:1px solid #ece7e0;">${escapeHtml(value)}</td></tr>`
  )).join("");
  const contact = doc.business.contactEmail ? `Questions? Reply to this email or write to ${escapeHtml(doc.business.contactEmail)}.` : "Questions? Just reply to this email.";
  return `<!doctype html><html><body style="margin:0;padding:0;background:#f4f1ec;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ec;padding:32px 12px;font-family:${FONT};">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e6e0d7;">
<tr><td style="background:#161316;padding:24px 32px;">
<p style="margin:0;font-size:11px;letter-spacing:0.2em;text-transform:uppercase;color:#e8a04c;font-weight:700;">${escapeHtml(doc.business.name)}</p>
<p style="margin:6px 0 0;font-family:Georgia,'Times New Roman',serif;font-size:24px;color:#f2efe9;">Invoice #${doc.number}</p>
</td></tr>
${practiceBannerRow(doc.practice)}<tr><td style="padding:28px 32px 8px;">${paragraphs}</td></tr>
<tr><td style="padding:0 32px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr>
<tr><td align="center" style="padding:28px 32px;">
<a href="${escapeHtml(linkUrl)}" style="display:inline-block;background:#e8a04c;color:#1a1209;font-size:15px;font-weight:700;text-decoration:none;padding:13px 34px;border-radius:999px;">View invoice</a>
</td></tr>
<tr><td style="padding:0 32px 28px;">
<p style="margin:0;font-size:12px;line-height:1.6;color:#8a837a;">${doc.practice ? escapeHtml(PRACTICE_NOTICE) : `Payments are made by Zelle or Venmo using the details on the invoice, and are confirmed by ${escapeHtml(doc.business.name)} once received.`} ${contact}</p>
</td></tr>
</table>
</td></tr></table></body></html>`;
}

function textBody(doc: InvoiceDocument, draft: InvoiceEmailDraft, linkUrl: string): string {
  const summary = summaryRows(doc).map(([label, value]) => `${label}: ${value}`).join("\n");
  return `${doc.practice ? `${PRACTICE_NOTICE}\n\n` : ""}${draft.message.trim()}\n\n${summary}\n\nView invoice: ${linkUrl}\n\n${doc.business.name}`;
}

/** The finished email. `linkUrl` is the client's private invoice link. */
export function buildInvoiceEmail(doc: InvoiceDocument, draft: InvoiceEmailDraft, to: string, linkUrl: string): InvoiceEmail {
  // The practice tag is put back even when the photographer edited it out of the subject.
  const subject = doc.practice ? practiceSubject(draft.subject) : draft.subject;
  return { ...draft, subject, to, html: htmlBody(doc, draft, linkUrl), text: textBody(doc, draft, linkUrl) };
}
