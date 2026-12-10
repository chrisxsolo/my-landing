// Server-only: starting an invoice, blank or from a booking. A new invoice
// is always a draft: nothing here issues it or emails anyone.

import type { SupabaseClient } from "@supabase/supabase-js";
import { BOOKING_INQUIRY_COLUMNS, INQUIRIES_TABLE, resolveBooking } from "../extension/bookingResolution";
import { NO_FACTS, type InvoiceDraft, type InvoiceInquiry } from "../invoiceDraft/types";
import { InvoiceError, throwInvoiceError } from "./errors";
import { blankInvoice, invoiceFromDraft } from "./fromDraft";
import { createPracticeInvoice, listInvoicesForInquiry, saveInvoice, type SavedInvoice } from "./store";
import type { InvoiceContent, InvoiceRecord, InvoiceSettings } from "./types";

const THREAD_UNREADABLE = "The email thread could not be read, so this invoice was built from the inquiry form alone. Check the date, location and price against what was agreed.";

type InvoiceBooking = InvoiceInquiry & { phone?: string | null };

async function loadInquiry(db: SupabaseClient, inquiryId: number): Promise<InvoiceBooking> {
  const { data, error } = await db.from(INQUIRIES_TABLE).select(`${BOOKING_INQUIRY_COLUMNS},phone`).eq("id", inquiryId).maybeSingle<InvoiceBooking>();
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
    today, inquiryMessage: inquiry.message, clientPhone: inquiry.phone, retainerDueDays: settings.retainer_due_days, taxRateBps: settings.default_tax_rate_bps,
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

const upcoming = (date: string | null, today: string): string | null => (date && date >= today ? date : null);

/**
 * Whether a copy may stay on the original's booking. A booking has one live
 * invoice, so payments find it: the copy keeps the link only when it replaces
 * a void invoice and the booking has no other live one.
 */
async function copyKeepsBooking(db: SupabaseClient, invoice: InvoiceRecord["invoice"]): Promise<boolean> {
  if (invoice.inquiry_id === null || invoice.status !== "void") return false;
  return (await listInvoicesForInquiry(db, invoice.inquiry_id)).every((other) => other.invoice.status === "void");
}

/**
 * A new draft with the same client, session, lines and payment split as
 * another invoice. It is issued today's date, and due dates already in the
 * past are left empty to be chosen again. Nothing is issued or sent, and no
 * payment is carried over. A practice invoice's copy is a practice invoice.
 */
export async function duplicateInvoice(db: SupabaseClient, record: InvoiceRecord, today: string): Promise<SavedInvoice> {
  const { invoice } = record;
  const linked = await copyKeepsBooking(db, invoice);
  const content: InvoiceContent = {
    fields: {
      inquiry_id: linked ? invoice.inquiry_id : null, client_session_id: linked ? invoice.client_session_id : null, client_name: invoice.client_name, client_email: invoice.client_email,
      client_phone: invoice.client_phone, service_key: invoice.service_key, service_label: invoice.service_label, session_date: invoice.session_date,
      session_time: invoice.session_time, location: invoice.location, city: invoice.city, county: invoice.county, issue_date: today,
      due_date: upcoming(invoice.due_date, today), notes: invoice.notes, internal_notes: invoice.internal_notes, tax_rate_bps: invoice.tax_rate_bps,
      review_reasons: invoice.review_reasons,
    },
    items: record.items.map(({ kind, catalog_key, name, description, quantity, unit_cents }) => ({ kind, catalog_key, name, description, quantity, unit_cents })),
    schedule: record.schedule.map(({ kind, label, amount_cents, due_date }) => ({ kind, label, amount_cents, due_date: upcoming(due_date, today) })),
    // The pricing run described the original: its warnings are not carried onto the copy.
    pricingSnapshot: null,
  };
  // The practice flag is set by the database for the copy, never carried in its fields.
  return invoice.is_practice ? createPracticeInvoice(db, content) : saveInvoice(db, null, 0, content);
}
