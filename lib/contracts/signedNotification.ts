// The studio receives a private link to the completed agreement even when
// optional client confirmations are disabled. Each contract sends once.
import { getValidTokens } from "../gmailTokens";
import { CONTRACT_SIGNATURE_NOTIFICATIONS_TABLE, STUDIO_COMPLETED_EMAIL_KEY_PREFIX } from "./constants";
import { contractLinkUrl } from "./clientLink";
import { buildContractDocument } from "./document";
import { buildContractEmail } from "./email";
import { claimAndDeliver, type ContractEmailContext } from "./emailSend";
import { ContractError } from "./errors";
import { loadBranding } from "./issue";
import { loadContractSettings } from "./settings";
import { loadContractRecord } from "./store";

async function deliverPhotographerSignedCopy(context: ContractEmailContext, contractId: string): Promise<void> {
  const record = await loadContractRecord(context.db, contractId);
  if (!record?.contract.completed_at) return;
  const tokens = await (context.gmail?.tokens ?? getValidTokens)();
  if (!tokens) throw new ContractError("contract_email_no_gmail", 409, "Connect Gmail to receive your signed contract copy.");
  const [settings, business] = await Promise.all([loadContractSettings(context.db), loadBranding(context.db)]);
  const doc = buildContractDocument(record, settings, business, context.today);
  const draft = { kind: "completed" as const, subject: `Signed contract #${doc.number}: ${doc.client.name}`,
    message: `${doc.client.name} has signed ${doc.title}.\n\n${record.contract.countersign_required ? "Your authorized photographer signature has been applied automatically. " : ""}The agreement is complete. Open the signed contract below to view, print, or download your copy.` };
  const email = buildContractEmail(doc, draft, tokens.email, contractLinkUrl(record.contract, context.origin));
  await claimAndDeliver(context, contractId, { kind: "completed", idempotency_key: `${STUDIO_COMPLETED_EMAIL_KEY_PREFIX}${contractId}`, subject: email.subject },
    tokens.email, async () => ({ email, fromName: business.name }), record.contract.is_practice, true);
}

const RETRY_DELAY_MS = 15 * 60 * 1000;
const BATCH_SIZE = 10;

/** The signature transaction queues this delivery. A known failure remains retryable. */
export async function sendPhotographerSignedCopy(context: ContractEmailContext, contractId: string): Promise<void> {
  try {
    await deliverPhotographerSignedCopy(context, contractId);
    const { error } = await context.db.from(CONTRACT_SIGNATURE_NOTIFICATIONS_TABLE)
      .update({ delivered_at: new Date().toISOString(), last_error: null }).eq("contract_id", contractId);
    if (error) throw error;
  } catch (failure) {
    const message = failure instanceof Error ? failure.message : "Signed copy delivery failed";
    const { error } = await context.db.from(CONTRACT_SIGNATURE_NOTIFICATIONS_TABLE)
      .update({ next_attempt_at: new Date(Date.now() + RETRY_DELAY_MS).toISOString(), last_error: message.slice(0, 500) })
      .eq("contract_id", contractId).is("delivered_at", null);
    if (error) console.error("[contracts] could not record notification retry", error.message);
    throw failure;
  }
}

/** Called only by the authenticated worker, with the same idempotency key as the initial send. */
export async function runContractSignedCopyWorker(context: ContractEmailContext): Promise<{ sent: number; failed: number }> {
  const { data, error } = await context.db.from(CONTRACT_SIGNATURE_NOTIFICATIONS_TABLE).select("contract_id")
    .is("delivered_at", null).lte("next_attempt_at", new Date().toISOString()).order("next_attempt_at").limit(BATCH_SIZE);
  if (error) throw error;
  let sent = 0; let failed = 0;
  for (const row of data ?? []) {
    try { await sendPhotographerSignedCopy(context, row.contract_id); sent++; }
    catch (failure) { failed++; console.error("[contracts] signed copy retry failed", failure instanceof Error ? failure.message : "error"); }
  }
  return { sent, failed };
}
