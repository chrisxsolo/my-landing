import type { SupabaseClient } from "@supabase/supabase-js";
import { InvoiceError } from "@/lib/invoices/errors";
import { materializePreset } from "@/lib/galleries/presetSettings";
import { BUNDLE_TABLE, PREPARATION_TABLE, type BundleInput, type BundleReview, type BundleRow } from "./schema";
import { validateReview } from "./review";

export function checked<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) {
    console.error("[booking-bundles] database operation failed:", result.error.message);
    if (result.error.message.includes("bundle_records_removed")) throw new InvoiceError("bundle_records_removed", 409, "Some records in this prepared booking were removed. Open the remaining records below; create any replacement documents in the invoice and contract editors.");
    if (result.error.message.includes("bundle_booking_missing")) throw new InvoiceError("bundle_booking_missing", 404, "This booking was removed. Choose a current booking.");
    if (result.error.message.includes("bundle_existing_documents")) throw new InvoiceError("bundle_existing_documents", 409, "This booking already has documents. Open its existing invoice and contract to continue; no drafts were replaced.");
    if (result.error.message.includes("bundle_session_mismatch")) throw new InvoiceError("bundle_session_mismatch", 400, "Choose a client session addressed to this booking's client.");
    if (result.error.message.includes("bundle_conflict")) throw new InvoiceError("bundle_conflict", 409, "This record changed. Reload it before saving again.");
    if (result.error.message.includes("questionnaire_link_invalid")) throw new InvoiceError("questionnaire_link_invalid", 410, "This booking link is no longer active. Ask the studio for a fresh link.");
    throw new InvoiceError("bundle_save_failed", 500, "The booking records could not be saved. Please try again.");
  }
  return result.data;
}

export async function listBundles(db: SupabaseClient): Promise<BundleRow[]> {
  return checked(await db.from(BUNDLE_TABLE).select("*").order("name")) as BundleRow[];
}

export async function saveBundle(db: SupabaseClient, input: BundleInput, id?: string, revision?: number): Promise<BundleRow> {
  const query = id ? db.from(BUNDLE_TABLE).update({ ...input, revision: (revision ?? 0) + 1 }).eq("id", id).eq("revision", revision)
    : db.from(BUNDLE_TABLE).insert(input);
  const row = checked(await query.select("*").maybeSingle()) as BundleRow | null;
  if (!row) throw new InvoiceError("bundle_conflict", 409, "This bundle changed elsewhere. Reload it before saving again.");
  return row;
}

export async function listPreparations(db: SupabaseClient) {
  return checked(await db.from(PREPARATION_TABLE).select("id,inquiry_id,invoice_id,contract_id,gallery_id,prep_subject,prep_message,questions,answers,submitted_at,revision,created_at,client_name,client_email").order("created_at", { ascending: false }).limit(100));
}

export async function prepareBundle(db: SupabaseClient, review: BundleReview, requestId: string) {
  validateReview(review);
  return checked(await db.rpc("prepare_booking_bundle", {
    p_request_id: requestId,
    p_review: review,
    p_gallery: materializePreset(review.bundle.gallery_settings),
  }));
}
