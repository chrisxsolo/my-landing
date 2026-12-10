// GET /api/admin/invoices/:id/pdf — the invoice as a PDF, for the photographer (drafts included, marked as a preview).

import { NextRequest, NextResponse } from "next/server";
import { buildInvoiceDocument } from "@/lib/invoices/document";
import { adminInvoiceRoute, requireInvoiceRecord } from "@/lib/invoices/http";
import { invoicePdfFilename, renderInvoicePdf } from "@/lib/invoices/pdf";
import { loadInvoiceSettings } from "@/lib/invoices/settings";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db, today }) => {
    const [record, settings] = await Promise.all([requireInvoiceRecord(db, id), loadInvoiceSettings(db)]);
    const document = buildInvoiceDocument(record, settings, today);
    const bytes = await renderInvoicePdf(document);
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${invoicePdfFilename(document)}"`,
        "Cache-Control": "private, no-store",
      },
    });
  });
}
