import type { SupabaseClient } from "@supabase/supabase-js";
import { documentIdFromToken, mintDocumentToken, verifyDocumentToken } from "@/lib/invoices/accessToken";
import { loadInvoiceRecord } from "@/lib/invoices/store";
import { loadContractRecord } from "@/lib/contracts/store";
import { deliverThroughGmail, gmailTokensFor } from "@/lib/invoices/emailSend";
import { loadInvoiceSettings } from "@/lib/invoices/settings";

export const RECOVERY_TABLE = "client_document_recoveries";
export type RecoveryScope = "invoice" | "contract";

/** No recipient or renewed URL comes from, or is returned to, the requester. */
export async function recoverClientDocument(db: SupabaseClient, scope: RecoveryScope, token: string, origin: string) {
  const id = documentIdFromToken(token);
  if (!id) return;
  const record = scope === "invoice" ? (await loadInvoiceRecord(db, id))?.invoice : (await loadContractRecord(db, id))?.contract;
  if (!record || !verifyDocumentToken(scope, token, id, record.link_version) || record.is_practice || record.status !== "sent") return;
  if (!record.link_expires_at || Date.parse(record.link_expires_at) > Date.now()) return;
  const [tokens, settings] = await Promise.all([gmailTokensFor({}, record.client_email), loadInvoiceSettings(db)]);
  const { data, error } = await db.rpc("renew_expired_client_document", { p_scope: scope, p_id: id, p_version: record.link_version });
  if (error) throw new Error("Could not renew the document link.");
  if (!data) return;
  const claim = data as { id: string; version: number; email: string };
  const url = `${origin}/${scope}/${mintDocumentToken(scope, id, claim.version)}`;
  const text = `You requested a fresh link to your photography ${scope}.\n\nOpen your document: ${url}\n\nThis link is private and expires in 30 days. Renewing access does not change any signing deadline or payment due date.`;
  try {
    // Plain text carries no client-controlled HTML. Origin is validated by the route.
    const transport = { gmail: { tokens: async () => tokens, fetch: ((input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(25_000) })) as typeof fetch } };
    const messageId = await deliverThroughGmail(transport, tokens, { to: claim.email, subject: `Your fresh ${scope} link`, text, html: `<p>You requested a fresh link to your photography ${scope}.</p><p><a href="${url}">Open your document</a></p><p>This private link expires in 30 days. Signing and payment deadlines are unchanged.</p>` }, settings.business_name);
    if (!messageId) throw new Error("Gmail did not confirm delivery.");
    const result = await db.from(RECOVERY_TABLE).update({ status: "sent", gmail_message_id: messageId }).eq("id", claim.id);
    if (result.error) throw new Error("Could not record renewal delivery.");
  } catch (error) {
    const saved = await db.from(RECOVERY_TABLE).update({ status: "uncertain" }).eq("id", claim.id);
    if (saved.error) console.error("[document-recovery] could not record delivery uncertainty");
    throw error;
  }
}
