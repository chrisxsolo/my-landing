import { pacificDay } from "@/lib/pacific";
// What the admin's Invoices screens are sent: each invoice with where it
// stands and what blocks it, worked out once on the server so the dashboard,
// the editor and the Send button all read the same answer.

import type { KnownPlace } from "../locations/places";
import type { InvoiceDisplayStatus } from "./constants";
import { invoiceLinkPath } from "./clientLink";
import { invoiceStanding, isUnpaid, type InvoiceStanding } from "./status";
import type { InvoiceRecord } from "./types";
import { bookingPath } from "../bookingJourney/access";
import { checkInvoice, type InvoiceCheck } from "./validate";

export interface InvoiceSummary {
  id: string;
  number: number;
  status: InvoiceDisplayStatus;
  /** A practice invoice: listed under Practice only, and left out of every total. */
  practice: boolean;
  clientName: string;
  clientEmail: string;
  serviceLabel: string;
  sessionDate: string | null;
  issueDate: string;
  dueDate: string | null;
  totalCents: number;
  paidCents: number;
  outstandingCents: number;
  overdueCents: number;
  inquiryId: number | null;
  /** Issued with nothing received yet, late or not: the dashboard's "Unpaid" filter. */
  unpaid: boolean;
  /** A draft that cannot be sent as it stands. */
  blocked: boolean;
  /** Issued with a balance but no scheduled payment left to ask the client for: the schedule needs correcting. */
  scheduleProblem: boolean;
  /** Client payment reports waiting for review. A claim, not money: never part of paid, outstanding or any metric. */
  pendingReports: number;
  sentAt: string | null;
  lastViewedAt: string | null;
  createdAt: string;
}

export interface InvoiceMetrics {
  outstandingCents: number;
  overdueCents: number;
  /** Payments recorded on invoices with a received date in the current studio month. */
  receivedThisMonthCents: number;
  awaitingPayment: number;
  overdue: number;
  drafts: number;
}

export interface InvoiceDetail {
  bookingPath?: string | null;
  record: InvoiceRecord;
  standing: InvoiceStanding;
  check: InvoiceCheck;
  /** The client link's path on this site; null for a void invoice. */
  linkPath: string | null;
}

const activePayments = (record: InvoiceRecord) => record.payments.filter((payment) => payment.status === "active");

export function standingOf(record: InvoiceRecord, today: string): InvoiceStanding {
  return invoiceStanding(record.invoice, record.schedule, activePayments(record), today);
}

export function checkOf(record: InvoiceRecord, today: string, places?: readonly KnownPlace[]): InvoiceCheck {
  return checkInvoice({ fields: record.invoice, items: record.items, schedule: record.schedule }, today, places);
}

export function summarizeInvoice(record: InvoiceRecord, today: string, places?: readonly KnownPlace[], pendingReports = 0): InvoiceSummary {
  const { invoice } = record;
  const standing = standingOf(record, today);
  return {
    id: invoice.id,
    number: invoice.invoice_number,
    status: standing.display,
    practice: invoice.is_practice === true,
    clientName: invoice.client_name,
    clientEmail: invoice.client_email,
    serviceLabel: invoice.service_label,
    sessionDate: invoice.session_date,
    issueDate: invoice.issue_date,
    dueDate: standing.next?.due_date ?? invoice.due_date,
    totalCents: invoice.total_cents,
    paidCents: standing.paidCents,
    outstandingCents: invoice.status === "sent" ? standing.outstandingCents : 0,
    overdueCents: standing.overdueCents,
    inquiryId: invoice.inquiry_id,
    unpaid: isUnpaid(standing, invoice.status),
    blocked: invoice.status === "draft" && checkOf(record, today, places).blockers.length > 0,
    scheduleProblem: invoice.status === "sent" && standing.settlement === "schedule_missing",
    pendingReports,
    sentAt: invoice.sent_at,
    lastViewedAt: invoice.last_viewed_at,
    createdAt: invoice.created_at,
  };
}

/** What is owed and what came in. Practice invoices and their simulated payments are never counted. */
export function invoiceMetrics(allRecords: readonly InvoiceRecord[], allSummaries: readonly InvoiceSummary[], today: string): InvoiceMetrics {
  const month = today.slice(0, 7);
  const records = allRecords.filter((record) => record.invoice.is_practice !== true);
  const summaries = allSummaries.filter((row) => !row.practice);
  const received = records
    .filter((record) => record.invoice.status !== "void")
    .flatMap(activePayments)
    .filter((payment) => pacificDay(payment.paid_at).slice(0, 7) === month)
    .reduce((total, payment) => total + payment.amount_cents, 0);
  return {
    outstandingCents: summaries.reduce((total, row) => total + row.outstandingCents, 0),
    overdueCents: summaries.reduce((total, row) => total + row.overdueCents, 0),
    receivedThisMonthCents: received,
    awaitingPayment: summaries.filter((row) => row.outstandingCents > 0).length,
    overdue: summaries.filter((row) => row.status === "overdue").length,
    drafts: summaries.filter((row) => row.status === "draft").length,
  };
}

export function invoiceDetail(record: InvoiceRecord, today: string, places?: readonly KnownPlace[]): InvoiceDetail {
  return {
    record,
    standing: standingOf(record, today),
    check: checkOf(record, today, places),
    linkPath: record.invoice.status === "void" ? null : invoiceLinkPath(record.invoice),
    bookingPath: record.invoice.status === "sent" && !record.invoice.is_practice ? bookingPath(record.invoice) : null,
  };
}
