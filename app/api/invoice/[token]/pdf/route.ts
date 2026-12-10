// GET /api/invoice/:token/pdf — the client's own invoice as a PDF, opened with their private link.

import { NextRequest, NextResponse } from "next/server";
import { todayInClientSessionTimeZone } from "@/lib/clientSessions";
import { resolveInvoiceLink } from "@/lib/invoices/clientLink";
import { buildInvoiceDocument } from "@/lib/invoices/document";
import { invoicePdfFilename, renderInvoicePdf } from "@/lib/invoices/pdf";
import { allowInvoiceLinkRequest, isPhotographer, PRIVATE_DOCUMENT_HEADERS } from "@/lib/invoices/publicAccess";
import { loadInvoiceSettings } from "@/lib/invoices/settings";
import { createSupabaseServerClient } from "@/lib/supabaseServer";

export const dynamic = "force-dynamic";

const refuse = (status: number) => new NextResponse(null, { status, headers: PRIVATE_DOCUMENT_HEADERS });

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!allowInvoiceLinkRequest(req.headers)) return refuse(429);
  try {
    const db = createSupabaseServerClient();
    const link = await resolveInvoiceLink(db, token, isPhotographer(req.cookies));
    if (link.access !== "granted") return refuse(link.access === "expired" ? 410 : 404);
    const document = buildInvoiceDocument(link.record, await loadInvoiceSettings(db), todayInClientSessionTimeZone());
    return new NextResponse(Buffer.from(await renderInvoicePdf(document)), {
      headers: { ...PRIVATE_DOCUMENT_HEADERS, "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${invoicePdfFilename(document)}"` },
    });
  } catch (error) {
    console.error("[invoices] client PDF failed:", error instanceof Error ? error.name : "error");
    return refuse(500);
  }
}
