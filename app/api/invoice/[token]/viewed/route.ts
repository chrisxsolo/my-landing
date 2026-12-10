// POST /api/invoice/:token/viewed — notes that the client opened their invoice.
// It records a view and nothing else: opening a link never marks anything paid.

import { NextRequest, NextResponse } from "next/server";
import { resolveInvoiceLink } from "@/lib/invoices/clientLink";
import { allowInvoiceLinkRequest, isPhotographer, PRIVATE_DOCUMENT_HEADERS } from "@/lib/invoices/publicAccess";
import { recordInvoiceView } from "@/lib/invoices/store";
import { createSupabaseServerClient } from "@/lib/supabaseServer";

export const dynamic = "force-dynamic";

const done = () => new NextResponse(null, { status: 204, headers: PRIVATE_DOCUMENT_HEADERS });

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // The photographer looking at a client's page is not the client seeing it.
  if (!allowInvoiceLinkRequest(req.headers) || isPhotographer(req.cookies)) return done();
  try {
    const db = createSupabaseServerClient();
    const link = await resolveInvoiceLink(db, token, false);
    if (link.access === "granted") await recordInvoiceView(db, link.record.invoice.id);
  } catch (error) {
    console.error("[invoices] view could not be recorded:", error instanceof Error ? error.name : "error");
  }
  // The same answer whatever happened: this route confirms nothing about a link.
  return done();
}
