// POST /api/admin/contracts/:id/sign — the photographer's own signature on a contract the client has signed.
// It is recorded only by this explicit request from the signed-in photographer, never automatically.

import { NextRequest, NextResponse } from "next/server";
import { sendAutomaticConfirmation } from "@/lib/contracts/emailSend";
import { completedContractPdf } from "@/lib/contracts/finalPdf";
import { requireContractRecord, signingEvidence } from "@/lib/contracts/http";
import { loadBranding } from "@/lib/contracts/issue";
import { loadContractSettings } from "@/lib/contracts/settings";
import { countersignContract } from "@/lib/contracts/signing";
import { countersignSchema } from "@/lib/contracts/types";
import { adminInvoiceRoute, parseInvoiceBody } from "@/lib/invoices/http";
import { siteOriginFor } from "@/lib/invoices/origin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db, today }) => {
    const body = await parseInvoiceBody(req, countersignSchema);
    const [record, settings, business] = await Promise.all([requireContractRecord(db, id), loadContractSettings(db), loadBranding(db)]);
    const signed = await countersignContract({ db, today, businessName: business.name }, record, settings, body, signingEvidence(req.headers));
    if (signed.completed) {
      // The signature is recorded. Storing the PDF and the optional confirmation follow, and neither can undo it.
      try {
        await completedContractPdf({ db, today, settings, business }, await requireContractRecord(db, id));
      } catch (error) {
        console.error("[contracts] completed PDF was not stored yet:", error instanceof Error ? error.name : "error");
      }
      await sendAutomaticConfirmation({ db, today, origin: siteOriginFor(req) }, id, "completed");
    }
    return NextResponse.json({ ok: true, completed: signed.completed });
  });
}
