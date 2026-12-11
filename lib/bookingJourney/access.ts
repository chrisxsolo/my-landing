import type { SupabaseClient } from "@supabase/supabase-js";
import { documentIdFromToken, mintDocumentToken, verifyDocumentToken } from "@/lib/invoices/accessToken";
import type { InvoiceLinkResult } from "@/lib/invoices/clientLink";
import { loadInvoiceRecord } from "@/lib/invoices/store";
import type { InvoiceRow } from "@/lib/invoices/types";

export function bookingPath(invoice: Pick<InvoiceRow, "id" | "link_version">): string {
  return `/booking/${mintDocumentToken("booking", invoice.id, invoice.link_version)}`;
}

/** A booking link grants access only to this invoice's explicitly linked session. */
export async function resolveBookingInvoice(db: SupabaseClient, token: string, photographer = false, now = new Date()): Promise<InvoiceLinkResult> {
  const id = documentIdFromToken(token);
  const record = id ? await loadInvoiceRecord(db, id) : null;
  if (!record || !verifyDocumentToken("booking", token, record.invoice.id, record.invoice.link_version)) return { access: "denied" };
  if (record.invoice.is_practice || record.invoice.status !== "sent") return { access: "denied" };
  if (!photographer && record.invoice.link_expires_at && Date.parse(record.invoice.link_expires_at) <= now.getTime()) return { access: "expired" };
  return { access: "granted", record, preview: photographer };
}
