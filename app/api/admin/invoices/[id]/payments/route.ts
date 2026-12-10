// POST /api/admin/invoices/:id/payments — record a payment the photographer has verified,
// reverse one recorded by mistake, or apply a payment already in the ledger.
// Nothing a client does reaches this route.

import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { InvoiceError } from "@/lib/invoices/errors";
import { adminInvoiceRoute, parseInvoiceBody, requireInvoiceRecord } from "@/lib/invoices/http";
import { attachInvoicePayment, recordInvoicePayment, reverseInvoicePayment, type RecordPaymentResult } from "@/lib/invoices/payments";
import { requirePendingReport, verifyPaymentReport } from "@/lib/invoices/paymentReports";
import { recordPaymentSchema, reversePaymentSchema, type ReportClosure } from "@/lib/invoices/types";

export const dynamic = "force-dynamic";

const paymentSchema = z.discriminatedUnion("action", [
  // payment_report_id: the client's report this payment answers, when it was recorded from "Review payment".
  recordPaymentSchema.extend({ action: z.literal("record"), payment_report_id: z.string().uuid().nullable().default(null) }),
  reversePaymentSchema.extend({ action: z.literal("reverse") }),
  z.object({ action: z.literal("attach"), payment_id: z.number().int().positive() }),
]);

/**
 * Marks the report verified by the payment that was just recorded. The money
 * is already in the ledger by now, so a failure here is reported, never
 * thrown: sending the same request again finds the same ledger row (same
 * idempotency key) and only closes the report.
 */
async function closeReport(db: SupabaseClient, invoiceId: string, reportId: string | null, result: RecordPaymentResult): Promise<ReportClosure> {
  if (!reportId || result.outcome === "possible_duplicate") return null;
  try {
    await verifyPaymentReport(db, invoiceId, reportId, result.paymentId);
    return { resolved: true };
  } catch (error) {
    return { resolved: false, error: error instanceof InvoiceError ? error.message : "The payment is recorded, but the report could not be closed." };
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db }) => {
    const body = await parseInvoiceBody(req, paymentSchema);
    const record = await requireInvoiceRecord(db, id);
    if (body.action === "record") {
      // Checked before any money is written: a report that is already closed never earns a ledger row.
      if (body.payment_report_id) await requirePendingReport(db, id, body.payment_report_id);
      // One report can pay for one ledger row at most: its id is the payment's idempotency key, whatever the browser sent.
      const result = await recordInvoicePayment(db, record, { ...body, idempotency_key: body.payment_report_id ?? body.idempotency_key });
      // A possible duplicate is a question back to the photographer, not a failure: only real errors carry an error status.
      return NextResponse.json({ ...result, report: await closeReport(db, id, body.payment_report_id, result) });
    }
    if (body.action === "reverse") return NextResponse.json(await reverseInvoicePayment(db, id, body.payment_id, body.reason, record.invoice.is_practice === true));
    if (record.invoice.is_practice) throw new InvoiceError("practice_invoice_no_ledger", 409, "Real payments cannot be put on a practice invoice.");
    await attachInvoicePayment(db, id, body.payment_id);
    return NextResponse.json({ ok: true });
  });
}
