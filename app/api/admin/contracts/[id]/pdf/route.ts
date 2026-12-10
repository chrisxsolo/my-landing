// GET /api/admin/contracts/:id/pdf — the contract as a PDF, for the photographer.
// A fully signed contract is served from its stored copy; anything else is drawn as it stands.

import { NextRequest, NextResponse } from "next/server";
import { buildContractDocument } from "@/lib/contracts/document";
import { completedContractPdf } from "@/lib/contracts/finalPdf";
import { requireContractRecord } from "@/lib/contracts/http";
import { loadBranding } from "@/lib/contracts/issue";
import { contractPdfFilename, renderContractPdf } from "@/lib/contracts/pdf";
import { loadContractSettings } from "@/lib/contracts/settings";
import { loadContractEvents } from "@/lib/contracts/store";
import { adminInvoiceRoute } from "@/lib/invoices/http";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db, today }) => {
    const [record, settings, business] = await Promise.all([requireContractRecord(db, id), loadContractSettings(db), loadBranding(db)]);
    const document = buildContractDocument(record, settings, business, today, true);
    const bytes = record.contract.completed_at
      ? await completedContractPdf({ db, today, settings, business }, record)
      : await renderContractPdf(document, [...await loadContractEvents(db, id)].reverse());
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${contractPdfFilename(document)}"`,
        "Cache-Control": "private, no-store",
      },
    });
  });
}
