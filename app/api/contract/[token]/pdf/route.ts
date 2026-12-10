// GET /api/contract/:token/pdf — the client's own contract as a PDF, opened with their private link.
// Before it is fully signed this is a reading copy; afterwards it is the stored, signed copy.

import { NextRequest, NextResponse } from "next/server";
import { buildContractDocument } from "@/lib/contracts/document";
import { completedContractPdf } from "@/lib/contracts/finalPdf";
import { loadBranding } from "@/lib/contracts/issue";
import { contractPdfFilename, renderContractPdf } from "@/lib/contracts/pdf";
import { contractLinkRoute } from "@/lib/contracts/publicRoute";
import { loadContractSettings } from "@/lib/contracts/settings";
import { loadContractEvents } from "@/lib/contracts/store";
import { PRIVATE_DOCUMENT_HEADERS } from "@/lib/invoices/publicAccess";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return contractLinkRoute(req, token, null, async ({ db, record, preview, today }) => {
    const [settings, business] = await Promise.all([loadContractSettings(db), loadBranding(db)]);
    const document = buildContractDocument(record, settings, business, today, preview);
    const bytes = record.contract.completed_at
      ? await completedContractPdf({ db, today, settings, business }, record)
      : await renderContractPdf(document, [...await loadContractEvents(db, record.contract.id)].reverse());
    return new NextResponse(Buffer.from(bytes), {
      headers: { ...PRIVATE_DOCUMENT_HEADERS, "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${contractPdfFilename(document)}"` },
    });
  });
}
