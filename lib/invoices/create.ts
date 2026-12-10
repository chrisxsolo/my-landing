// Server-only: starting an invoice, blank or from a booking. A new invoice
// is always a draft: nothing here issues it or emails anyone.

import type { SupabaseClient } from "@supabase/supabase-js";
import { BOOKING_INQUIRY_COLUMNS, INQUIRIES_TABLE, resolveBooking } from "../extension/bookingResolution";
import { NO_FACTS, type InvoiceDraft, type InvoiceInquiry } from "../invoiceDraft/types";
import { InvoiceError, throwInvoiceError } from "./errors";
import { blankInvoice, invoiceFromDraft } from "./fromDraft";
import { listInvoicesForInquiry, saveInvoice, type SavedInvoice } from "./store";
import type { InvoiceContent, InvoiceSettings } from "./types";

const THREAD_UNREADABLE = "The email thread could not be read, so this invoice was built from the inquiry form alone. Check the date, location and price against what was agreed.";

async function loadInquiry(db: SupabaseClient, inquiryId: number): Promise<InvoiceInquiry> {
  const { data, error } = await db.from(INQUIRIES_TABLE).select(BOOKING_INQUIRY_COLUMNS).eq("id", inquiryId).maybeSingle<InvoiceInquiry>();
  if (error) throwInvoiceError("load booking", error);
  if (!data) throw new InvoiceError("invoice_booking_not_found", 404, "That booking was not found.");
  return data;
}

/** The resolver's draft, and whether it had to work without the email thread. */
async function draftFor(db: SupabaseClient, inquiry: InvoiceInquiry): Promise<{ draft: InvoiceDraft; threadRead: boolean }> {
  const fromThread = await resolveBooking(db, inquiry).catch((error: unknown) => {
    console.error("[invoices] booking thread could not be read:", error instanceof Error ? error.name : "error");
    return null;
  });
  const resolved = fromThread ?? await resolveBooking(db, inquiry, { facts: NO_FACTS });
  if (!resolved.ok) throw new InvoiceError("invoice_booking_unresolved", 422, "This booking could not be priced automatically. Start a blank invoice instead.");
  return { draft: resolved.draft, threadRead: fromThread !== null };
}

/** The invoice content for a booking, priced by the booking resolver. */
export async function contentForInquiry(db: SupabaseClient, inquiryId: number, today: string, settings: InvoiceSettings): Promise<InvoiceContent> {
  const inquiry = await loadInquiry(db, inquiryId);
  const { draft, threadRead } = await draftFor(db, inquiry);
  const content = invoiceFromDraft(draft, {
    today, inquiryMessage: inquiry.message, retainerDueDays: settings.retainer_due_days, taxRateBps: settings.default_tax_rate_bps,
  });
  if (threadRead) return content;
  return { ...content, fields: { ...content.fields, review_reasons: [THREAD_UNREADABLE, ...content.fields.review_reasons] } };
}

/**
 * A draft invoice for a booking. A booking that already has a live invoice
 * gets a second one only when the photographer says so.
 */
export async function createInvoiceForInquiry(
  db: SupabaseClient, inquiryId: number, today: string, settings: InvoiceSettings, allowSecond: boolean,
): Promise<SavedInvoice> {
  const live = (await listInvoicesForInquiry(db, inquiryId)).filter((record) => record.invoice.status !== "void");
  if (live.length && !allowSecond) {
    throw new InvoiceError("invoice_exists", 409, `This booking already has invoice #${live[0].invoice.invoice_number}.`);
  }
  return saveInvoice(db, null, 0, await contentForInquiry(db, inquiryId, today, settings));
}

export function createBlankInvoice(db: SupabaseClient, today: string, settings: InvoiceSettings): Promise<SavedInvoice> {
  return saveInvoice(db, null, 0, blankInvoice(today, settings.default_tax_rate_bps));
}
