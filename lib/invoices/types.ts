// The shapes native invoices travel in: what the editor saves, and what the
// database returns. Request bodies are checked against the schemas here
// before anything reaches Postgres.

import { z } from "zod";
import {
  INVOICE_ITEM_KINDS, INVOICE_SCHEDULE_KINDS, INVOICE_PAYMENT_METHODS, CLIENT_PAYMENT_METHODS,
  MAX_INVOICE_CENTS, MAX_ITEM_QUANTITY, type ClientPaymentMethod, type InvoiceStoredStatus, type PaymentReportNoticeStatus, type PaymentReportStatus,
} from "./constants";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Dates are YYYY-MM-DD.");
const cents = z.number().int().min(0).max(MAX_INVOICE_CENTS);
const line = (max: number) => z.string().trim().max(max);

export const invoiceItemSchema = z.object({
  kind: z.enum(INVOICE_ITEM_KINDS),
  catalog_key: line(120).default(""),
  // A blank name is allowed in a draft; it blocks issuing instead (validate.ts).
  name: line(200),
  description: z.string().max(2000).default(""),
  quantity: z.number().int().min(1).max(MAX_ITEM_QUANTITY),
  unit_cents: cents,
});
export type InvoiceItemInput = z.infer<typeof invoiceItemSchema>;

export const invoiceScheduleSchema = z.object({
  kind: z.enum(INVOICE_SCHEDULE_KINDS),
  label: line(120).min(1, "Each payment needs a description."),
  amount_cents: cents.min(1, "Each payment needs an amount."),
  due_date: isoDate.nullable(),
});
export type InvoiceScheduleInput = z.infer<typeof invoiceScheduleSchema>;

export const invoiceFieldsSchema = z.object({
  inquiry_id: z.number().int().positive().nullable(),
  client_session_id: z.string().uuid().nullable(),
  client_name: line(200),
  client_email: line(320),
  client_phone: line(60),
  service_key: line(60),
  service_label: line(120),
  session_date: isoDate.nullable(),
  session_time: line(80),
  location: line(300),
  city: line(120),
  county: line(120),
  issue_date: isoDate,
  due_date: isoDate.nullable(),
  notes: z.string().max(4000),
  internal_notes: z.string().max(4000),
  tax_rate_bps: z.number().int().min(0).max(2500),
  review_reasons: z.array(z.string().min(1).max(600)).max(30),
});
export type InvoiceFieldsInput = z.infer<typeof invoiceFieldsSchema>;

export const invoiceSaveSchema = z.object({
  expected_revision: z.number().int().min(1),
  fields: invoiceFieldsSchema,
  items: z.array(invoiceItemSchema).max(40),
  schedule: z.array(invoiceScheduleSchema).max(24),
});
export type InvoiceSaveInput = z.infer<typeof invoiceSaveSchema>;

/** Everything needed to create or replace an invoice's content. */
export interface InvoiceContent {
  fields: InvoiceFieldsInput;
  items: InvoiceItemInput[];
  schedule: InvoiceScheduleInput[];
  /** What the booking resolver said when the invoice was generated; kept for reference, never re-read for prices. */
  pricingSnapshot?: InvoicePricingSnapshot | null;
}

export interface InvoicePricingSnapshot {
  source: "booking_resolver";
  generatedAt: string;
  /** Things to look at that do not block sending. */
  warnings: string[];
  draft: unknown;
}

export const recordPaymentSchema = z.object({
  idempotency_key: z.string().uuid("A payment needs an idempotency key."),
  amount: z.string().trim().min(1, "Enter the amount received."),
  method: z.enum(INVOICE_PAYMENT_METHODS),
  received_on: isoDate,
  reference: line(120).default(""),
  note: line(500).default(""),
  /** Set after the reviewer saw the look-alike or the over-balance warning and chose to go on. */
  confirm_duplicate: z.boolean().default(false),
  allow_overpayment: z.boolean().default(false),
});
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

export const reversePaymentSchema = z.object({
  payment_id: z.number().int().positive(),
  reason: line(500).min(3, "Say why the payment is being reversed."),
});

/** One line a client typed: trimmed, bounded, and free of control, direction-override and line-separator characters. */
const clientLine = (max: number) => line(max).regex(/^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]*$/u, "Use plain text only.");

/** What a client sends with "Notify studio". The invoice and the client come from the signed link, never from here. */
export const paymentReportSchema = z.strictObject({
  idempotency_key: z.string().uuid("The report was incomplete. Reload the page and try again."),
  method: z.enum(CLIENT_PAYMENT_METHODS, "Choose how you paid."),
  amount: z.string().trim().min(1, "Enter the amount you sent.").max(20, "Enter the amount you sent."),
  payer_name: clientLine(120).default(""),
  reference: clientLine(120).default(""),
  /** Set only by the explicit "report a separate payment" action. */
  separate_transfer: z.boolean().default(false),
});
/** What happened to the client's report after a payment was recorded from it. Null when there was no report, or the payment was held as a possible duplicate. */
export type ReportClosure = { resolved: true } | { resolved: false; error: string } | null;

export type PaymentReportInput = z.infer<typeof paymentReportSchema>;

export const invoiceSettingsSchema = z.object({
  business_name: line(120).min(1),
  contact_email: line(320),
  contact_phone: line(60),
  banner_image_url: line(600),
  accepted_methods: z.array(z.enum(CLIENT_PAYMENT_METHODS)).max(CLIENT_PAYMENT_METHODS.length),
  recipient_name: line(120),
  zelle_recipient: line(200),
  zelle_qr_url: line(600),
  venmo_username: line(80),
  venmo_link: line(300),
  venmo_qr_url: line(600),
  payment_instructions: z.string().max(1200),
  reference_instructions: z.string().max(600),
  default_tax_rate_bps: z.number().int().min(0).max(2500),
  retainer_due_days: z.number().int().min(0).max(60),
  reminders_enabled: z.boolean(),
});
export type InvoiceSettings = z.infer<typeof invoiceSettingsSchema>;

export interface InvoiceRow extends Omit<InvoiceFieldsInput, "review_reasons"> {
  id: string;
  invoice_number: number;
  /** Set by the database when the invoice is created, never afterwards. A practice invoice only ever goes to the photographer and never counts as money. */
  is_practice: boolean;
  status: InvoiceStoredStatus;
  currency: "USD";
  subtotal_cents: number;
  discount_cents: number;
  tax_cents: number;
  total_cents: number;
  review_reasons: string[];
  pricing_snapshot: InvoicePricingSnapshot | null;
  link_version: number;
  link_expires_at: string | null;
  sent_at: string | null;
  first_viewed_at: string | null;
  last_viewed_at: string | null;
  view_count: number;
  voided_at: string | null;
  void_reason: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
}

export interface InvoiceItemRow extends InvoiceItemInput { id: string; invoice_id: string; position: number }
export interface InvoiceScheduleRow extends InvoiceScheduleInput { id: string; invoice_id: string; position: number }

/** A ledger payment, as far as an invoice needs to know it. */
export interface InvoicePaymentRow {
  id: number;
  invoice_id: string | null;
  inquiry_id: number | null;
  amount_cents: number;
  method: string;
  payment_type: string;
  note: string;
  status: string;
  paid_at: string;
  source: string;
}

export interface InvoiceEventRow { id: number; invoice_id: string; kind: string; actor: string; detail: Record<string, unknown>; created_at: string }

export interface InvoiceEmailRow {
  id: string;
  invoice_id: string;
  kind: "invoice" | "reminder" | "receipt";
  idempotency_key: string;
  to_email: string;
  subject: string;
  status: "sending" | "sent" | "failed";
  error: string | null;
  created_at: string;
  sent_at: string | null;
}

/** A client's claim that they sent a payment. Unverified until the photographer ties it to a ledger payment. */
export interface InvoicePaymentReportRow {
  id: string;
  invoice_id: string;
  idempotency_key: string;
  method: ClientPaymentMethod;
  amount_cents: number;
  payer_name: string;
  reference: string;
  status: PaymentReportStatus;
  reported_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  review_note: string | null;
  payment_id: number | null;
  notification_status: PaymentReportNoticeStatus;
  notification_attempts: number;
  notification_next_attempt_at: string;
  notification_lease_until: string | null;
  notification_sent_at: string | null;
  notification_provider_id: string | null;
  notification_error: string | null;
  /** Validated server-side before reuse; absent on reports created before snapshot support. */
  notification_snapshot?: unknown;
}

/** One invoice with everything that belongs to it. `payments` are the ledger rows attached to it, any status. */
export interface InvoiceRecord {
  invoice: InvoiceRow;
  items: InvoiceItemRow[];
  schedule: InvoiceScheduleRow[];
  payments: InvoicePaymentRow[];
}
