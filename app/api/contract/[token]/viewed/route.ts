// POST /api/contract/:token/viewed — notes that the client opened their contract.
// It records a view and nothing else: opening a link never signs anything.

import { NextRequest, NextResponse } from "next/server";
import { resolveContractLink } from "@/lib/contracts/clientLink";
import { allowContractLinkRequest } from "@/lib/contracts/http";
import { requestViewer } from "@/lib/contracts/publicRoute";
import { recordContractView } from "@/lib/contracts/store";
import { clientAddress, PRIVATE_DOCUMENT_HEADERS } from "@/lib/invoices/publicAccess";
import { createSupabaseServerClient } from "@/lib/supabaseServer";

export const dynamic = "force-dynamic";

const done = () => new NextResponse(null, { status: 204, headers: PRIVATE_DOCUMENT_HEADERS });

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const viewer = requestViewer(req);
  // The photographer looking at a client's page is not the client seeing it. Only practising as the client is looked up at all.
  if (!allowContractLinkRequest(req.headers) || (viewer.photographer && !viewer.rehearse)) return done();
  try {
    const db = createSupabaseServerClient();
    const link = await resolveContractLink(db, token, viewer);
    // A rehearsal the contract does not allow is still the photographer's preview.
    if (link.access === "granted" && !link.preview) await recordContractView(db, link.record.contract.id, clientAddress(req.headers));
  } catch (error) {
    console.error("[contracts] view could not be recorded:", error instanceof Error ? error.name : "error");
  }
  // The same answer whatever happened: this route confirms nothing about a link.
  return done();
}
