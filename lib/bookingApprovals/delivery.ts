import { createHash } from "node:crypto";
import { documentEmailShell, emailButton, emailParagraphs, escapeHtml } from "@/lib/clientDocumentEmail";
import { checkContract } from "@/lib/contracts/checks";
import { contractLinkUrl } from "@/lib/contracts/clientLink";
import { loadContractRecord } from "@/lib/contracts/store";
import { loadContractSettings } from "@/lib/contracts/settings";
import { invoiceLinkUrl } from "@/lib/invoices/clientLink";
import { deliverThroughGmail, GmailSendRejectedError, gmailTokensFor, type EmailContext } from "@/lib/invoices/emailSend";
import { requireInvoiceRecord, type InvoiceRouteContext } from "@/lib/invoices/http";
import { formatCents } from "@/lib/invoices/money";
import { LIVE_ORIGIN } from "@/lib/invoices/origin";
import { loadInvoiceSettings } from "@/lib/invoices/settings";
import { buildInvoiceDocument } from "@/lib/invoices/document";
import { messageId, sentMatch } from "./gmail";
import { flags, type Approval, type Inquiry } from "./model";
import { block } from "./pricing";
import { review } from "./review";
import { result, sync, stale } from "./store";

type Context = InvoiceRouteContext & Pick<EmailContext, "gmail">;
export async function previews({ db, today }: Context, row: Approval) {
  if (!row.invoice_id || !row.contract_id) block("Prepare the documents first.");
  const [invoice, contract, settings, studio] = await Promise.all([
    requireInvoiceRecord(db, row.invoice_id),
    loadContractRecord(db, row.contract_id),
    loadInvoiceSettings(db),
    loadContractSettings(db),
  ]);
  if (
    !contract ||
    invoice.invoice.is_practice ||
    contract.contract.is_practice ||
    contract.contract.invoice_id !== invoice.invoice.id ||
    invoice.invoice.client_email !== row.recipient ||
    contract.contract.client_email !== row.recipient
  )
    block("Document identity mismatch.");
  const check = checkContract(contract.contract, studio, today, invoice.invoice);
  return {
    invoice: buildInvoiceDocument(invoice, settings, today),
    contract: check.rendered.text,
    blockers: check.blockers,
    invoiceUrl: invoiceLinkUrl(invoice.invoice, LIVE_ORIGIN),
    contractUrl: contractLinkUrl(contract.contract, LIVE_ORIGIN),
  };
}

function compose(row: Approval, preview: Awaited<ReturnType<typeof previews>>) {
  const business = preview.invoice.business.name;
  const subject = "Your photography agreement and invoice #" + preview.invoice.number + " from " + business;
  const summary =
    preview.invoice.session.service + " · " + formatCents(row.total!) + " total · " + formatCents(row.deposit!) + " initial payment";
  const intro =
    "Hi " + preview.invoice.client.firstName + ",\n\nPlease review and sign your agreement, then open your invoice for payment instructions.";
  const html = documentEmailShell(
    business,
    escapeHtml(summary),
    '<tr><td style="padding:24px 30px">' +
      emailParagraphs(intro) +
      "</td></tr>" +
      emailButton("Review agreement", preview.contractUrl) +
      emailButton("View invoice", preview.invoiceUrl),
    "Please reply with any questions.",
  );
  const text = [intro, summary, "Agreement: " + preview.contractUrl, "Invoice: " + preview.invoiceUrl, business].join("\n\n");
  return { to: row.recipient, subject, html, text };
}

export function reviewHash(row: Approval, { invoice, contract }: Awaited<ReturnType<typeof previews>>) {
  return createHash("sha256")
    .update(JSON.stringify([row.id, row.revision, row.digest, invoice, contract]))
    .digest("hex");
}

async function finish(ctx: Context, row: Approval, outcome: "accepted" | "failed" | "unknown", provider: string | null) {
  const { data, error } = await ctx.db.rpc("finish_booking_delivery", {
    p_intent: row.intent,
    p_attempt: row.attempts,
    p_result: outcome,
    p_provider: provider,
  });
  if (error) block("Outcome not recorded. Check Gmail Sent before taking any further action.");
  return data;
}
export async function reconcile(ctx: Context, row: Approval) {
  if (!row.intent || !["unknown", "sending"].includes(row.state)) block("No uncertain delivery to check.");
  return finish(ctx, row, "accepted", await sentMatch(row.intent, row.recipient));
}

export async function deliver(ctx: Context, person: Inquiry, row: Approval, action: "approve" | "retry", seconds: number, expectedHash: string) {
  if (!flags().send) block("Delivery is disabled.");
  if (
    !row.facts ||
    row.problem ||
    row.recipient !== person.email.trim().toLowerCase() ||
    row.state !== (action === "retry" ? "failed" : "ready")
  )
    block(stale);
  const [preview, tokens] = await Promise.all([previews(ctx, row), gmailTokensFor(ctx, row.recipient)]);
  if (reviewHash(row, preview) !== expectedHash) block(stale);
  const fresh = await review({ ...ctx, today: preview.invoice.issueDate }, person, row.facts, row);
  if (
    fresh.digest !== row.digest ||
    preview.invoice.totalCents !== fresh.total ||
    preview.blockers.length ||
    fresh.review.invoice.schedule.some((s) => s.due_date && s.due_date < ctx.today)
  )
    block("Prices, terms or dates changed. Check and save the drafts again.");
  if (row.source) {
    if (row.source.account !== tokens.email.toLowerCase()) block("Verify the sending account.");
    const latest = await sync(ctx, person, row);
    if (latest.revision !== row.revision || latest.problem) block("Mail changed or could not be verified. Reload the evidence before sending.");
  }
  const email = compose(row, preview);
  if (!flags().send) block("Delivery is paused.");
  const { data, error } = await ctx.db.rpc("claim_booking_delivery", {
    p_id: row.id,
    p_revision: row.revision,
    p_digest: row.digest,
    p_text: preview.contract,
    p_subject: email.subject,
    p_retry: action === "retry",
    p_seconds: seconds,
  });
  const claimed = result(data, error) as Approval;
  let provider: string;
  try {
    provider = await deliverThroughGmail(ctx, tokens, email, preview.invoice.business.name, false, messageId(claimed.intent!));
  } catch (err) {
    const outcome = err instanceof GmailSendRejectedError ? "failed" : "unknown";
    await finish(ctx, claimed, outcome, null);
    return outcome;
  }
  await finish(ctx, claimed, "accepted", provider);
  return "accepted";
}
