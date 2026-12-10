// POST /api/admin/invoices/:id/payment-reports — the photographer's side of a
// client's payment report: close it without a payment, tie it to a payment
// that is already in the ledger on this invoice, or re-send its notice.
//
// Nothing here records money. Recording a payment stays where it was
// (…/payments); a report only ever points at a ledger row that already exists.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminInvoiceRoute, parseInvoiceBody, requireInvoiceRecord } from "@/lib/invoices/http";
import { InvoiceError } from "@/lib/invoices/errors";
import { deliverPaymentReportNotice } from "@/lib/invoices/paymentReportNotifications";
import { dismissPaymentReport, loadPaymentReports, verifyPaymentReport } from "@/lib/invoices/paymentReports";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const reportId = z.string().uuid("That payment report was not found.");
const reportActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("dismiss"), report_id: reportId, note: z.string().trim().max(500).default("") }),
  z.object({ action: z.literal("link"), report_id: reportId, payment_id: z.number().int().positive() }),
  z.object({ action: z.literal("retry_notice"), report_id: reportId }),
]);

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db }) => {
    const body = await parseInvoiceBody(req, reportActionSchema);
    await requireInvoiceRecord(db, id);
    if (body.action === "dismiss") return NextResponse.json(await dismissPaymentReport(db, id, body.report_id, body.note));
    if (body.action === "link") return NextResponse.json(await verifyPaymentReport(db, id, body.report_id, body.payment_id));

    const report = (await loadPaymentReports(db, id)).find((entry) => entry.id === body.report_id);
    if (!report) throw new InvoiceError("payment_report_not_found", 404, "That payment report is not on this invoice.");
    if (report.notification_status === "sent") return NextResponse.json({ outcome: "already_sent" });
    const outcome = await deliverPaymentReportNotice(db, report.id, { force: true });
    if (outcome === "sent") return NextResponse.json({ outcome });
    const message = outcome === "not_claimed" ? "The notice is already being sent. Reload in a moment." : "The notice could not be sent. The report is still saved here.";
    throw new InvoiceError("payment_report_notice_failed", outcome === "not_claimed" ? 409 : 502, message);
  });
}
