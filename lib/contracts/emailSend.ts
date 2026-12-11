// Server-only: sending a contract email through the photographer's own
// Gmail. Nothing is sent without an explicit request carrying a one-time
// key: the key is written to contract_emails before Gmail is called, so the
// same request can never send twice, and a second email of the same kind
// needs the photographer to say so.

import type { SupabaseClient } from "@supabase/supabase-js";
import { deliverThroughGmail, GmailSendRejectedError, gmailTokensFor, type EmailContext } from "../invoices/emailSend";
import { contractLinkUrl } from "./clientLink";
import { CONTRACT_EMAILS_TABLE, STUDIO_COMPLETED_EMAIL_KEY_PREFIX, type ContractEmailKind } from "./constants";
import { buildContractDocument } from "./document";
import { buildContractEmail, contractEmailDraft, type ContractEmail } from "./email";
import { ContractError } from "./errors";
import { checkOfContract, issueDraftContract, loadBranding } from "./issue";
import { loadContractSettings } from "./settings";
import { loadContractEmails, loadContractRecord, logContractEvent } from "./store";
import type { ContractEmailRow, ContractRecord, ContractSettings } from "./types";

const UNIQUE_VIOLATION = "23505";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type ContractEmailContext = Pick<EmailContext, "db" | "today" | "origin" | "gmail">;

export interface SendContractEmailInput {
  /** Server-only review guard, run against the exact composed email before transport. */
  before_delivery?: (email: ContractEmail) => Promise<void>;
  /** Bulk review must not retry a delivery Gmail may already have accepted. */
  hold_unknown_delivery?: boolean;
  kind: ContractEmailKind;
  idempotency_key: string;
  subject: string;
  message: string;
  /** Set once the photographer has been told this kind of email already went out. */
  confirm_resend: boolean;
}

export type SendContractEmailResult =
  | { outcome: "sent" | "already_sent"; to: string }
  | { outcome: "confirm_resend"; lastSentAt: string; to: string };

export interface ContractEmailPreview { email: ContractEmail; problems: string[]; lastSentAt: string | null }

async function kindProblems(context: ContractEmailContext, record: ContractRecord, kind: ContractEmailKind, settings: ContractSettings): Promise<string[]> {
  const { contract } = record;
  if (contract.status === "void") return ["A void contract cannot be emailed."];
  if (contract.superseded_by_id) return ["This contract was replaced. Email the newer one."];
  if (kind === "contract" && contract.status === "draft") return (await checkOfContract(context.db, record, settings, context.today)).blockers;
  if (contract.status !== "sent") return ["Send the contract before sending anything else about it."];
  if (kind === "signed") return contract.client_signed_at ? [] : ["The client has not signed yet."];
  if (kind === "completed") return contract.completed_at ? [] : ["The contract is not fully signed yet."];
  if (contract.client_signed_at) return ["The client has already signed this contract."];
  if (kind === "reminder" && !settings.reminders_enabled) return ["Signature reminders are turned off in Contract settings."];
  return [];
}

async function sendProblems(context: ContractEmailContext, record: ContractRecord, kind: ContractEmailKind, settings: ContractSettings): Promise<string[]> {
  const address = EMAIL.test(record.contract.client_email.trim()) ? [] : ["The contract has no usable client email address."];
  return [...new Set([...address, ...await kindProblems(context, record, kind, settings)])];
}

const lastSent = (emails: readonly ContractEmailRow[], kind: ContractEmailKind) => emails.find((email) =>
  email.kind === kind && email.status === "sent" && !email.idempotency_key.startsWith(STUDIO_COMPLETED_EMAIL_KEY_PREFIX),
)?.sent_at ?? null;

async function composed(context: ContractEmailContext, record: ContractRecord, settings: ContractSettings, kind: ContractEmailKind, edits?: { subject: string; message: string }): Promise<{ email: ContractEmail; fromName: string }> {
  const business = await loadBranding(context.db);
  const doc = buildContractDocument(record, settings, business, context.today);
  const draft = { ...contractEmailDraft(doc, kind), ...(edits ?? {}) };
  return { email: buildContractEmail(doc, draft, record.contract.client_email.trim(), contractLinkUrl(record.contract, context.origin)), fromName: business.name };
}

/** The email as it would go out, with anything that stops it. Sends nothing. */
export async function previewContractEmail(context: ContractEmailContext, record: ContractRecord, kind: ContractEmailKind, edits?: { subject: string; message: string }): Promise<ContractEmailPreview> {
  const [settings, emails] = await Promise.all([loadContractSettings(context.db), loadContractEmails(context.db, record.contract.id)]);
  return {
    email: (await composed(context, record, settings, kind, edits)).email,
    problems: await sendProblems(context, record, kind, settings),
    lastSentAt: lastSent(emails, kind),
  };
}

/** What reserves one send: its kind (a contract email kind, or the sign-in code), its one-time key and its subject. */
export interface EmailClaim { kind: string; idempotency_key: string; subject: string }

type Claim = { state: "claimed"; rowId: string } | { state: "already_sent" };

/** Reserves the key. A key that already sent is reported, one mid-send is refused, one that failed may try again. */
async function claimSend(db: SupabaseClient, contractId: string, input: EmailClaim, to: string): Promise<Claim> {
  const row = { contract_id: contractId, kind: input.kind, idempotency_key: input.idempotency_key, to_email: to, subject: input.subject, status: "sending" };
  const inserted = await db.from(CONTRACT_EMAILS_TABLE).insert(row).select("id").single();
  if (!inserted.error) return { state: "claimed", rowId: inserted.data.id as string };
  if (inserted.error.code !== UNIQUE_VIOLATION) throw new ContractError("contract_email_failed", 500, "The email could not be queued. Nothing was sent.");

  const retried = await db.from(CONTRACT_EMAILS_TABLE).update({ status: "sending", error: null, to_email: to, subject: input.subject })
    .eq("idempotency_key", input.idempotency_key).eq("contract_id", contractId).eq("status", "failed").select("id");
  if (retried.data?.length) return { state: "claimed", rowId: retried.data[0].id as string };
  const existing = await db.from(CONTRACT_EMAILS_TABLE).select("status").eq("idempotency_key", input.idempotency_key).maybeSingle();
  if (existing.data?.status === "sent") return { state: "already_sent" };
  throw new ContractError("contract_email_in_progress", 409, "This email was already started and did not finish. Check your Gmail Sent folder before trying again.");
}

async function finishSend(db: SupabaseClient, contractId: string, rowId: string, kind: string, to: string, outcome: { messageId: string } | { error: string }): Promise<void> {
  const sent = "messageId" in outcome;
  const update = sent
    ? { status: "sent", gmail_message_id: outcome.messageId, sent_at: new Date().toISOString(), error: null }
    : { status: "failed", error: outcome.error.slice(0, 300) };
  const { error } = await db.from(CONTRACT_EMAILS_TABLE).update(update).eq("id", rowId);
  if (error) console.error("[contracts] could not record the email outcome:", error.message);
  await logContractEvent(db, contractId, sent ? "email_sent" : "email_failed", { kind, to });
}

/** Claims the key, sends, and records the outcome. `compose` runs after the claim, so it sees the contract as issued. */
export async function claimAndDeliver(
  context: ContractEmailContext, contractId: string, input: EmailClaim, to: string,
  compose: () => Promise<{ email: ContractEmail; fromName: string }>,
  /** True for a practice contract: it goes to the sending account itself or it is refused before anything is claimed or issued. */
  practice = false,
  holdUnknownDelivery = false,
): Promise<"sent" | "already_sent"> {
  const tokens = await gmailTokensFor(context, to, practice);
  const claim = await claimSend(context.db, contractId, input, to);
  if (claim.state === "already_sent") return "already_sent";
  let deliveryStarted = false;
  let delivered = false;
  try {
    const { email, fromName } = await compose();
    deliveryStarted = true;
    const messageId = await deliverThroughGmail(context, tokens, email, fromName, practice);
    delivered = true;
    await finishSend(context.db, contractId, claim.rowId, input.kind, to, { messageId });
    return "sent";
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    if (delivered) throw error;
    if (holdUnknownDelivery && deliveryStarted && !(error instanceof GmailSendRejectedError)) {
      const { error: saveError } = await context.db.from(CONTRACT_EMAILS_TABLE)
        .update({ error: "Delivery outcome unknown. Check Gmail Sent before retrying." }).eq("id", claim.rowId);
      if (saveError) console.error("[contracts] could not record uncertain delivery", saveError.message);
      await logContractEvent(context.db, contractId, "email_delivery_unknown", { kind: input.kind, to });
      throw new ContractError("contract_email_delivery_unknown", 502, "Delivery outcome unknown. Check Gmail Sent before retrying.");
    }
    await finishSend(context.db, contractId, claim.rowId, input.kind, to, { error: reason });
    if (error instanceof ContractError) throw error;
    throw new ContractError("contract_email_failed", 502, `The email was not sent: ${reason}`);
  }
}

/**
 * Sends one email about a contract. Sending the contract itself issues a
 * draft first, so the link in the email opens.
 */
export async function sendContractEmail(context: ContractEmailContext, record: ContractRecord, input: SendContractEmailInput): Promise<SendContractEmailResult> {
  const { db } = context;
  const [settings, emails] = await Promise.all([loadContractSettings(db), loadContractEmails(db, record.contract.id)]);
  const to = record.contract.client_email.trim();
  const problems = await sendProblems(context, record, input.kind, settings);
  if (problems.length) throw new ContractError("contract_blocked", 400, problems[0]);

  if (emails.some((email) => email.idempotency_key === input.idempotency_key && email.status === "sent")) return { outcome: "already_sent", to };
  const previous = lastSent(emails, input.kind);
  if (previous && !input.confirm_resend) return { outcome: "confirm_resend", lastSentAt: previous, to };

  const outcome = await claimAndDeliver(context, record.contract.id, input, to, async () => {
    await issueDraftContract(db, record, settings, context.today);
    const current = (await loadContractRecord(db, record.contract.id)) ?? record;
    const draft = await composed(context, current, settings, input.kind, { subject: input.subject, message: input.message });
    await input.before_delivery?.(draft.email);
    return draft;
  }, record.contract.is_practice === true, input.hold_unknown_delivery === true);
  return { outcome, to };
}

/**
 * The confirmation a signature triggers, sent only when the photographer
 * has switched confirmations on. It never throws: a signature that was
 * recorded stays recorded whether or not the email goes.
 */
export async function sendAutomaticConfirmation(context: ContractEmailContext, contractId: string, kind: "signed" | "completed"): Promise<void> {
  try {
    const settings = await loadContractSettings(context.db);
    const record = settings.confirmation_emails_enabled ? await loadContractRecord(context.db, contractId) : null;
    if (!record) return;
    const draft = await composed(context, record, settings, kind);
    const input = { kind, idempotency_key: `auto-${kind}-${contractId}`, subject: draft.email.subject };
    await claimAndDeliver(context, contractId, input, record.contract.client_email.trim(), async () => draft, record.contract.is_practice === true);
  } catch (error) {
    console.error("[contracts] automatic confirmation was not sent:", error instanceof Error ? error.name : "error");
  }
}
