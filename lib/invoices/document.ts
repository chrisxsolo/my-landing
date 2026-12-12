import { PT, dateForDisplay } from "@/lib/pacific";
// The invoice as a client sees it. The web page, the PDF and the email are
// all rendered from this one object, so they cannot show different numbers.
// It carries nothing internal: no notes to self, no review reasons, no
// resolver output, no ledger ids.

import { CLIENT_STATUS_LABELS, type ClientInvoiceStatus } from "./constants";
import { practicePaymentInstructions } from "../practice/constants";
import { lineAmountCents } from "./money";
import type { InstallmentStatus } from "./schedule";
import { paymentInstructionsFor, type PaymentInstructions } from "./settings";
import { invoiceStanding, type InvoiceSettlement, type InvoiceStanding } from "./status";
import type { InvoiceRecord, InvoiceSettings } from "./types";

export interface InvoiceDocumentLine {
  name: string;
  description: string;
  quantity: number;
  unitCents: number;
  amountCents: number;
  discount: boolean;
}

export interface InvoiceDocumentPayment {
  label: string;
  amountCents: number;
  remainingCents: number;
  dueDate: string | null;
  status: InstallmentStatus;
  statusLabel: string;
  receivedOn: string | null;
}

export interface InvoiceDocument {
  number: number;
  status: ClientInvoiceStatus;
  statusLabel: string;
  /** True for a draft the photographer is previewing; a client is never shown one. */
  preview: boolean;
  /** True for a practice invoice: not a real booking, nothing owed, placeholder payment details. */
  practice: boolean;
  business: { name: string; contactEmail: string; contactPhone: string; bannerImageUrl: string };
  client: { name: string; firstName: string };
  issueDate: string;
  dueDate: string | null;
  session: { service: string; date: string | null; time: string; location: string };
  lines: InvoiceDocumentLine[];
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  paidCents: number;
  outstandingCents: number;
  payments: InvoiceDocumentPayment[];
  /** Whether money is being asked for; see status.ts. Only "settled" is paid, and only "payment_due" has a payment to make. */
  settlement: InvoiceSettlement;
  /** The payment to make next, never more than the balance. Null whenever the settlement is not "payment_due", which is not the same as paid. */
  next: { label: string; amountCents: number; dueDate: string | null } | null;
  notes: string;
  instructions: PaymentInstructions;
}

const INSTALLMENT_LABELS: Record<InstallmentStatus, string> = {
  paid: "Paid", partially_paid: "Partially paid", unpaid: "Unpaid", overdue: "Overdue",
};

/** A total of zero was never unpaid: it reads as nothing due, not as money outstanding or received. */
export const NOTHING_DUE_LABEL = "No payment due";

function statusLabelFor(standing: InvoiceStanding): string {
  return standing.settlement === "nothing_due" ? NOTHING_DUE_LABEL : CLIENT_STATUS_LABELS[standing.client];
}

function nextPaymentFor(standing: InvoiceStanding): InvoiceDocument["next"] {
  if (standing.settlement !== "payment_due" || !standing.next) return null;
  return { label: standing.next.label, amountCents: standing.dueNowCents, dueDate: standing.next.due_date };
}

/** "2026-12-17" → "December 17, 2026". */
export function formatLongDate(isoDate: string | null): string {
  if (!isoDate) return "";
  return new Intl.DateTimeFormat("en-US", { timeZone: PT, month: "long", day: "numeric", year: "numeric" }).format(dateForDisplay(isoDate));
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

function locationLine(location: string, city: string): string {
  const place = location.trim();
  return !city.trim() || place.toLowerCase().includes(city.trim().toLowerCase()) ? place : [place, city.trim()].filter(Boolean).join(", ");
}

/** `today` is the studio's calendar date, YYYY-MM-DD. */
export function buildInvoiceDocument(record: InvoiceRecord, settings: InvoiceSettings, today: string): InvoiceDocument {
  const { invoice } = record;
  const active = record.payments.filter((payment) => payment.status === "active");
  const standing = invoiceStanding(invoice, record.schedule, active, today);
  return {
    number: invoice.invoice_number,
    status: standing.client,
    statusLabel: statusLabelFor(standing),
    preview: invoice.status === "draft",
    practice: invoice.is_practice === true,
    business: {
      name: settings.business_name, contactEmail: settings.contact_email, contactPhone: settings.contact_phone, bannerImageUrl: settings.banner_image_url,
    },
    client: { name: invoice.client_name, firstName: firstName(invoice.client_name) },
    issueDate: invoice.issue_date,
    dueDate: invoice.due_date,
    session: {
      service: invoice.service_label, date: invoice.session_date, time: invoice.session_time, location: locationLine(invoice.location, invoice.city),
    },
    lines: record.items.map((item) => ({
      name: item.name, description: item.description, quantity: item.quantity, unitCents: item.unit_cents,
      amountCents: lineAmountCents(item), discount: item.kind === "discount",
    })),
    subtotalCents: invoice.subtotal_cents,
    discountCents: invoice.discount_cents,
    taxCents: invoice.tax_cents,
    totalCents: invoice.total_cents,
    paidCents: standing.paidCents,
    outstandingCents: standing.outstandingCents,
    // A cancelled invoice has no payments left to make, so it lists none as "unpaid" or "overdue".
    payments: standing.settlement === "void" ? [] : standing.installments.map((line) => ({
      label: line.label, amountCents: line.amount_cents, remainingCents: line.remainingCents, dueDate: line.due_date,
      status: line.status, statusLabel: INSTALLMENT_LABELS[line.status], receivedOn: line.receivedOn,
    })),
    settlement: standing.settlement,
    next: nextPaymentFor(standing),
    notes: invoice.notes,
    // A practice invoice never shows the studio's real payment details, links or QR codes.
    instructions: invoice.is_practice === true ? practicePaymentInstructions(invoice.invoice_number) : paymentInstructionsFor(settings, invoice.invoice_number),
  };
}
