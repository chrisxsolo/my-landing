// Server-only: the private link to an invoice, and what a link is allowed to
// open. A client never needs an account; holding the link is the access.

import type { SupabaseClient } from "@supabase/supabase-js";
import { documentIdFromToken, mintDocumentToken, verifyDocumentToken } from "./accessToken";
import { CLIENT_INVOICE_PATH } from "./constants";
import { loadInvoiceRecord } from "./store";
import type { InvoiceRecord, InvoiceRow } from "./types";

const SITE_URL = "https://www.soloxsnaps.com";

export type InvoiceLinkResult =
  | { access: "granted"; record: InvoiceRecord; preview: boolean }
  /** A genuine link that no longer opens: say so plainly, with nothing about the invoice. */
  | { access: "expired" }
  | { access: "denied" };

export function invoiceLinkPath(invoice: Pick<InvoiceRow, "id" | "link_version">): string {
  return `${CLIENT_INVOICE_PATH}/${mintDocumentToken("invoice", invoice.id, invoice.link_version)}`;
}

/** The address a client opens. `origin` is the request's own origin in development and previews. */
export function invoiceLinkUrl(invoice: Pick<InvoiceRow, "id" | "link_version">, origin: string = SITE_URL): string {
  return `${origin.replace(/\/$/, "")}${invoiceLinkPath(invoice)}`;
}

/**
 * Opens an invoice from its link. A token that is malformed, signed for
 * another invoice or signed for a replaced link is "denied" and looks the
 * same as an invoice that does not exist. A draft opens only for the signed-in
 * photographer, as a preview; a void invoice still opens, marked void.
 */
export async function resolveInvoiceLink(db: SupabaseClient, token: string, isAdmin: boolean, now: Date = new Date()): Promise<InvoiceLinkResult> {
  const id = documentIdFromToken(token);
  if (!id) return { access: "denied" };
  const record = await loadInvoiceRecord(db, id);
  if (!record || !verifyDocumentToken("invoice", token, record.invoice.id, record.invoice.link_version)) return { access: "denied" };
  if (record.invoice.status === "draft") return isAdmin ? { access: "granted", record, preview: true } : { access: "denied" };
  const expiry = record.invoice.link_expires_at;
  if (!isAdmin && expiry && new Date(expiry).getTime() < now.getTime()) return { access: "expired" };
  return { access: "granted", record, preview: isAdmin };
}
