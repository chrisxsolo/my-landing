// GET /api/admin/invoices/export — the invoice list as a CSV download.

import { NextRequest, NextResponse } from "next/server";
import { summarizeInvoice } from "@/lib/invoices/adminView";
import { invoicesCsv } from "@/lib/invoices/csv";
import { adminInvoiceRoute } from "@/lib/invoices/http";
import { listInvoiceRecords } from "@/lib/invoices/store";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db, today }) => {
    // Practice invoices are rehearsals, not money: they never appear in the export.
    const rows = (await listInvoiceRecords(db)).filter((record) => record.invoice.is_practice !== true).map((record) => summarizeInvoice(record, today));
    return new NextResponse(invoicesCsv(rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="soloxsnaps-invoices-${today}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  });
}
