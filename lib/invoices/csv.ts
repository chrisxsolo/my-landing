// The invoice list as a spreadsheet, for the photographer's own records.

import { INVOICE_STATUS_LABELS } from "./constants";
import type { InvoiceSummary } from "./adminView";

const HEADER = ["Invoice", "Status", "Client", "Email", "Service", "Session date", "Issued", "Due", "Total", "Paid", "Outstanding"];

const dollars = (cents: number) => (cents / 100).toFixed(2);

/** Quoted, and never starting with a character a spreadsheet would run as a formula. */
function cell(value: string | number | null): string {
  const text = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function invoicesCsv(rows: readonly InvoiceSummary[]): string {
  const lines = rows.map((row) => [
    row.number, INVOICE_STATUS_LABELS[row.status], row.clientName, row.clientEmail, row.serviceLabel, row.sessionDate, row.issueDate,
    row.dueDate, dollars(row.totalCents), dollars(row.paidCents), dollars(row.outstandingCents),
  ]);
  return [HEADER, ...lines].map((line) => line.map(cell).join(",")).join("\r\n");
}
