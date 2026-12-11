import type { SupabaseClient } from "@supabase/supabase-js";
import type { ContractRow } from "@/lib/contracts/types";
import { loadInvoiceRecord } from "@/lib/invoices/store";

/** Optional navigation must never prevent reading or signing an agreement. */
export async function invoiceForContractNavigation(db: SupabaseClient, contract: ContractRow) {
  if (contract.is_practice || !contract.invoice_id) return null;
  try {
    const candidate = await loadInvoiceRecord(db, contract.invoice_id);
    const invoice = candidate?.invoice;
    if (!invoice || invoice.is_practice || invoice.status !== "sent"
      || invoice.client_email.trim().toLowerCase() !== contract.client_email.trim().toLowerCase()
      || (invoice.link_expires_at && Date.parse(invoice.link_expires_at) <= Date.now())) return null;
    return invoice;
  } catch (error) {
    console.error("[booking-journey] optional invoice navigation unavailable", error instanceof Error ? error.name : "Error");
    return null;
  }
}
