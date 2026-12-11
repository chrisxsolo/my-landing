// Synthetic clients, invoices and sessions for portal-document tests.

import type { ClientSessionRow } from "@/lib/clientSessions";
import type { InvoiceRow } from "@/lib/invoices/types";

export const ANA = "ana@example.com";
export const SESSION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const OTHER_SESSION_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
export const INVOICE_ID = "11111111-1111-4111-8111-111111111111";
export const NOW = new Date("2027-03-10T20:00:00Z");

export const sessionRow = (over: Partial<ClientSessionRow> = {}): ClientSessionRow => ({
  id: SESSION_ID, client_user_id: null, client_email: ANA, client_name: "Ana Synthetic", session_type: "Graduation",
  session_date: "2027-05-16", location: "Synthetic Campus", meeting_point: null, current_status: "booked",
  estimated_delivery_date: null, gallery_url: null, invoice_status: null, contract_status: null, backup_status: null,
  internal_notes: null, client_notes: null, created_at: "2027-03-01T00:00:00Z", updated_at: "2027-03-01T00:00:00Z",
  google_linked_at: null, portal_autofill: true, ...over,
});

export const invoiceRow = (over: Partial<InvoiceRow> = {}): InvoiceRow => ({
  id: INVOICE_ID, invoice_number: 2001, is_practice: false, status: "sent", currency: "USD", inquiry_id: 501, client_session_id: null,
  client_name: "Ana Synthetic", client_email: ANA, client_phone: "", service_key: "graduation", service_label: "Graduation Session",
  session_date: "2027-05-16", session_time: "", location: "Synthetic Campus", city: "", county: "", issue_date: "2027-03-10",
  due_date: "2027-05-16", notes: "", internal_notes: "", tax_rate_bps: 0, subtotal_cents: 42500, discount_cents: 0, tax_cents: 0,
  total_cents: 42500, review_reasons: [], pricing_snapshot: null, link_version: 1, link_expires_at: "2028-03-10T00:00:00Z",
  sent_at: "2027-03-10T19:00:00Z", first_viewed_at: null, last_viewed_at: null, view_count: 0, voided_at: null, void_reason: null,
  revision: 1, created_at: "2027-03-10T19:00:00Z", updated_at: "2027-03-10T19:00:00Z", ...over,
});
