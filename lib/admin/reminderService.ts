import { previewInvoiceEmail, sendInvoiceEmail, type EmailContext } from "../invoices/emailSend";
import { previewContractEmail, sendContractEmail } from "../contracts/emailSend";
import { requireInvoiceRecord } from "../invoices/http";
import { requireContractRecord } from "../contracts/http";
import { clientCanSign } from "../contracts/status";
import { loadInvoiceEmails } from "../invoices/store";
import { loadContractEmails } from "../contracts/store";
import { loadPaymentReports } from "../invoices/paymentReports";
import { assertReviewedReminder, reminderReviewHash, reminderSendKey } from "./documentReminders";
import type { ReminderDocumentType, ReminderPreview } from "./reminderTypes";

type BeforeDelivery = (email: { to: string; subject: string; message: string; html: string; text: string }) => Promise<void>;
const expired = (date: string | null) => date && Date.parse(date) <= Date.now() ? ["The client link has expired. Renew it before sending a reminder."] : [];
const unresolved = (emails: { kind: string; status: string; idempotency_key?: string }[], ownKey?: string) => emails.some(email => email.kind === "reminder" && email.status === "sending" && (!ownKey || email.idempotency_key !== ownKey))
  ? ["A reminder is sending or its delivery is uncertain. Check Gmail Sent before trying again."] : [];

export async function loadReminder(context: EmailContext, type: ReminderDocumentType, id: string, ownKey?: string) {
  if (type === "invoices") {
    const record = await requireInvoiceRecord(context.db, id);
    const preview = await previewInvoiceEmail(context, record, "reminder");
    const reports = await loadPaymentReports(context.db, id);
    const problems = [...preview.problems, ...unresolved(await loadInvoiceEmails(context.db, id), ownKey), ...expired(record.invoice.link_expires_at), ...(reports.some(report => report.status === "pending") ? ["Review the pending payment report before sending a reminder."] : []), ...(record.invoice.is_practice ? ["Practice invoices are excluded from bulk reminders."] : [])];
    const review = { id, label: `Invoice #${record.invoice.invoice_number}`, ...preview.email, lastSentAt: preview.lastSentAt, problems };
    return { preview: { ...review, reviewHash: reminderReviewHash(review) } as ReminderPreview,
      send: (key: string, beforeDelivery?: BeforeDelivery) => sendInvoiceEmail(context, record, { before_delivery: beforeDelivery, kind: "reminder", idempotency_key: key, subject: review.subject, message: review.message, confirm_resend: true }) };
  }
  const record = await requireContractRecord(context.db, id);
  const preview = await previewContractEmail(context, record, "reminder");
  const problems = [...preview.problems, ...unresolved(await loadContractEmails(context.db, id), ownKey), ...expired(record.contract.link_expires_at),
    ...(!clientCanSign(record.contract, context.today) ? ["This contract is no longer awaiting the client's signature."] : []),
    ...(record.contract.is_practice ? ["Practice contracts are excluded from bulk reminders."] : [])];
  const review = { id, label: `Contract #${record.contract.contract_number}`, ...preview.email, lastSentAt: preview.lastSentAt, problems };
  return { preview: { ...review, reviewHash: reminderReviewHash(review) } as ReminderPreview,
    send: (key: string, beforeDelivery?: BeforeDelivery) => sendContractEmail(context, record, { before_delivery: beforeDelivery, hold_unknown_delivery: true, kind: "reminder", idempotency_key: key, subject: review.subject, message: review.message, confirm_resend: true }) };
}

export async function sendReviewedReminder(context: EmailContext, input: {
  type: ReminderDocumentType; id: string; reviewHash: string; includeRecent: boolean;
}) {
  const current = await loadReminder(context, input.type, input.id);
  assertReviewedReminder(current.preview, input.reviewHash, input.includeRecent);
  const key = reminderSendKey(input.type, input.id, input.reviewHash);
  return current.send(key, async email => {
    const latest = await loadReminder(context, input.type, input.id, key);
    assertReviewedReminder(latest.preview, input.reviewHash, input.includeRecent);
    assertReviewedReminder({ ...latest.preview, ...email }, input.reviewHash, input.includeRecent);
  });
}
