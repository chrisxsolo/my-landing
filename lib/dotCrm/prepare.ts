import { createHash } from "node:crypto";
import { TABLE as APPROVALS } from "@/lib/bookingApprovals/model";
import { LIVE_ORIGIN } from "@/lib/invoices/origin";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadTemplate } from "@/lib/contracts/templates";
import { loadContractSettings } from "@/lib/contracts/settings";
import { InvoiceError } from "@/lib/invoices/errors";
import { invoiceFieldsSchema } from "@/lib/invoices/types";
import { contractFieldsSchema } from "@/lib/contracts/types";
import { buildCrmDrafts } from "./content";
import { checked, CRM_REQUESTS_TABLE, loadBooking, savedDraftDetails } from "./read";
import type { ConfirmedBooking } from "./schema";

const SAVE_ERRORS: Record<string, string> = {
  crm_existing_documents: "This booking already has documents. Use soloxsnaps_get_booking to open its existing drafts; no documents were replaced.",
  crm_request_conflict: "This request ID was already used for different details. Check the existing booking before using a new request ID.",
  crm_records_removed: "A previously prepared document was removed. Open the booking in admin; no replacement was created.",
  crm_booking_mismatch: "The booking's email changed or does not match. Look up the client again.",
  crm_template_changed: "The contract template changed. Read the current options and try again.",
};
export async function prepareCrmDrafts(db: SupabaseClient, requestId: string, input: ConfirmedBooking, today: string) {
  const hash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  const previous = checked(await db.from(CRM_REQUESTS_TABLE).select("request_hash,invoice_id,contract_id").eq("request_id", requestId).maybeSingle());
  if (previous) {
    if (previous.request_hash !== hash) throw new InvoiceError("crm_request_conflict", 409, SAVE_ERRORS.crm_request_conflict);
    if (!previous.invoice_id || !previous.contract_id) throw new InvoiceError("crm_records_removed", 409, SAVE_ERRORS.crm_records_removed);
    return { ...await savedDraftDetails(db, previous.invoice_id, previous.contract_id, today), reused: true };
  }
  if (process.env.CRM_ORCHESTRATION_ENABLED === "true" && process.env.BOOKING_SHADOW !== "true") {
    const managed = checked(await db.from(APPROVALS).select("id").eq("inquiry_id", input.inquiry_id).maybeSingle());
    if (managed) throw new InvoiceError("crm_managed_booking", 409,
      "Review the managed booking at " + LIVE_ORIGIN + "/admin/booking-approvals?inquiry=" + input.inquiry_id);
  }
  const [inquiry, template, settings] = await Promise.all([loadBooking(db, input.inquiry_id), loadTemplate(db, input.template_id), loadContractSettings(db)]);
  if (inquiry.email.trim().toLowerCase() !== input.client_email || !inquiry.name?.trim())
    throw new InvoiceError("crm_booking_mismatch", 409, SAVE_ERRORS.crm_booking_mismatch);
  if (template.archived_at) throw new InvoiceError("crm_template_changed", 409, SAVE_ERRORS.crm_template_changed);
  const content = buildCrmDrafts(input, inquiry, template, settings, today);
  invoiceFieldsSchema.parse(content.invoice.fields);
  contractFieldsSchema.parse(content.contract);
  const result = await db.rpc("prepare_dot_booking_drafts", { p_request_id: requestId, p_request_hash: hash, p_invoice: content.invoice, p_contract: content.contract });
  if (result.error) {
    const code = Object.keys(SAVE_ERRORS).find((key) => result.error.message.includes(key));
    console.error("[dot-crm] prepare failed", code ?? result.error.code);
    throw new InvoiceError(code ?? "crm_prepare_failed", code ? 409 : 500, code ? SAVE_ERRORS[code] : "Draft preparation could not be confirmed. Retry with the same request ID; do not create a duplicate.");
  }
  return { ...await savedDraftDetails(db, result.data.invoice_id, result.data.contract_id, today), reused: result.data.reused };
}
