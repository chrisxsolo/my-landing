import type { SupabaseClient } from "@supabase/supabase-js";
import { INQUIRIES_TABLE } from "@/lib/extension/bookingResolution";
import { INVOICES_TABLE } from "@/lib/invoices/constants";
import { CONTRACTS_TABLE, CONTRACT_TEMPLATES_TABLE } from "@/lib/contracts/constants";
import { LIVE_ORIGIN } from "@/lib/invoices/origin";
import { InvoiceError } from "@/lib/invoices/errors";
import { loadInvoiceRecord } from "@/lib/invoices/store";
import { loadInvoiceSettings } from "@/lib/invoices/settings";
import { loadContractSettings } from "@/lib/contracts/settings";
import { BUNDLE_PACKAGES } from "@/lib/bookingBundles/catalog";
import { contractValues, CONTRACT_FIELD_KEYS } from "@/lib/contracts/variables";
import { renderContractText } from "@/lib/contracts/template";

export const BOOKING_COLUMNS = "id,name,email,phone,session_type,session_date,date_in_mind,location,school,status";
export const PAGE_SIZE = 20;
export const CRM_REQUESTS_TABLE = "dot_crm_draft_requests";
export interface CrmBooking { id: number; name: string; email: string; phone: string | null; session_type: string | null; session_date: string | null; location: string | null }
export function checked<T>(result: { data: T; error: { code?: string } | null }): T {
  if (result.error) { console.error("[dot-crm] database read failed", result.error.code); throw new InvoiceError("crm_read_failed", 500, "CRM data could not be read. Retry the lookup before preparing drafts."); }
  return result.data;
}
export const reviewLinks = (invoiceId: string, contractId: string) => ({
  invoice: `${LIVE_ORIGIN}/admin?tab=invoices&invoice=${invoiceId}`,
  contract: `${LIVE_ORIGIN}/admin?tab=contracts&contract=${contractId}`,
});
export async function loadBooking(db: SupabaseClient, id: number): Promise<CrmBooking> {
  const row = checked(await db.from(INQUIRIES_TABLE).select(BOOKING_COLUMNS).eq("id", id).maybeSingle());
  if (!row) throw new InvoiceError("crm_booking_missing", 404, "Booking not found. Search by client email first.");
  return row as CrmBooking;
}
export async function searchBookings(db: SupabaseClient, input: { field: "email" | "name"; query: string; offset: number }) {
  const escaped = input.query.replace(/[\\%_]/g, (character) => `\\${character}`);
  const rows = checked(await db.from(INQUIRIES_TABLE).select(BOOKING_COLUMNS).ilike(input.field, `%${escaped}%`)
    .order("id", { ascending: false }).range(input.offset, input.offset + PAGE_SIZE)) ?? [];
  return { bookings: rows.slice(0, PAGE_SIZE), next_offset: rows.length > PAGE_SIZE ? input.offset + PAGE_SIZE : null, facts_are_unconfirmed: true };
}
export async function bookingDetails(db: SupabaseClient, inquiryId: number) {
  const [booking, invoiceResult, contractResult] = await Promise.all([
    loadBooking(db, inquiryId),
    db.from(INVOICES_TABLE).select("id,invoice_number,status,revision,total_cents,session_date,session_time,location,client_email").is("deleted_at", null).eq("inquiry_id", inquiryId).order("created_at", { ascending: false }).limit(25),
    db.from(CONTRACTS_TABLE).select("id,contract_number,status,revision,invoice_id,session_date,client_email,review_reasons").is("deleted_at", null).eq("inquiry_id", inquiryId).order("created_at", { ascending: false }).limit(25),
  ]);
  return { booking, facts_are_unconfirmed: true,
    invoices: (checked(invoiceResult) ?? []).map((row) => ({ ...row, review_url: reviewLinks(row.id, "").invoice })),
    contracts: (checked(contractResult) ?? []).map((row) => ({ ...row, review_url: reviewLinks("", row.id).contract })),
  };
}
export async function draftOptions(db: SupabaseClient) {
  const [templates, invoice, contract] = await Promise.all([
    db.from(CONTRACT_TEMPLATES_TABLE).select("id,name,version,service_keys,countersign_required").is("archived_at", null).order("name").limit(100),
    loadInvoiceSettings(db), loadContractSettings(db),
  ]);
  return { templates: checked(templates), packages: BUNDLE_PACKAGES, currency: "USD", timezone: "America/Los_Angeles",
    defaults: { tax_rate_bps: invoice.default_tax_rate_bps, retainer_due_days: invoice.retainer_due_days, sign_within_days: contract.sign_within_days },
    note: "Catalog prices and studio defaults are not client-confirmed facts. Custom agreed line items are supported. No automatic sending.",
  };
}
export async function savedDraftDetails(db: SupabaseClient, invoiceId: string, contractId: string, today: string) {
  const [invoice, result, settings] = await Promise.all([
    loadInvoiceRecord(db, invoiceId),
    db.from(CONTRACTS_TABLE).select("id,status,revision,invoice_id,variables,review_reasons,body,contract_number,client_name,client_email").is("deleted_at", null).eq("id", contractId).maybeSingle(),
    loadContractSettings(db),
  ]);
  const savedContract = checked(result);
  if (!invoice || !savedContract) throw new InvoiceError("crm_records_removed", 409, "A previously prepared document was removed. Open the booking in admin; no replacement was created.");
  const rendered = renderContractText(savedContract.body, contractValues(savedContract, settings, today), CONTRACT_FIELD_KEYS);
  const { id, status, revision, invoice_id, variables, review_reasons } = savedContract;
  const contract = { id, status, revision, invoice_id, variables, review_reasons };
  return { invoice: { id: invoiceId, status: invoice.invoice.status, total_cents: invoice.invoice.total_cents, session_date: invoice.invoice.session_date,
    session_time: invoice.invoice.session_time, location: invoice.invoice.location, items: invoice.items.map(({ name, description, kind, quantity, unit_cents }) => ({ name, description, kind, quantity, unit_cents })),
    schedule: invoice.schedule.map(({ kind, label, amount_cents, due_date }) => ({ kind, label, amount_cents, due_date })) },
    contract, missing_contract_fields: [...rendered.missing, ...rendered.unknown],
    review_links: reviewLinks(invoiceId, contractId), sent_by_this_operation: false, review_required: true };
}
