// POST /api/contract/:token/sign — the client's signature. It uses their private link,
// their consent to electronic records, their stated intent to sign, and the fingerprint of the text they read.

import { NextRequest } from "next/server";
import { sendAutomaticConfirmation } from "@/lib/contracts/emailSend";
import { ContractError } from "@/lib/contracts/errors";
import { completedContractPdf } from "@/lib/contracts/finalPdf";
import { sendPhotographerSignedCopy } from "@/lib/contracts/signedNotification";
import { signingEvidence } from "@/lib/contracts/http";
import { loadBranding } from "@/lib/contracts/issue";
import { contractLinkRoute, privateJson, requireClient } from "@/lib/contracts/publicRoute";
import { loadContractSettings } from "@/lib/contracts/settings";
import { signViaPrivateLink } from "@/lib/contracts/signing";
import { loadContractRecord } from "@/lib/contracts/store";
import { directClientSignSchema } from "@/lib/contracts/types";
import { siteOriginFor } from "@/lib/invoices/origin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const body = directClientSignSchema.safeParse(await req.json().catch(() => null));
  return contractLinkRoute(req, token, "sign", async ({ db, record, preview, today }) => {
    if (!body.success) throw new ContractError("contract_invalid_request", 400, body.error.issues[0]?.message ?? "The request was not understood.");
    requireClient({ preview, record });
    const [settings, business] = await Promise.all([loadContractSettings(db), loadBranding(db)]);
    const signed = await signViaPrivateLink({ db, today, businessName: business.name }, record, body.data, signingEvidence(req.headers));
    // The signature is recorded. Storing the PDF and the optional confirmation follow, and neither can undo it.
    if (signed.completed) {
      try {
        const current = await loadContractRecord(db, record.contract.id);
        if (current) await completedContractPdf({ db, today, settings, business }, current);
      } catch (error) {
        console.error("[contracts] completed PDF was not stored yet:", error instanceof Error ? error.name : "error");
      }
    }
    const emailContext = { db, today, origin: siteOriginFor(req) };
    await Promise.all([
      sendAutomaticConfirmation(emailContext, record.contract.id, "signed"),
      sendPhotographerSignedCopy(emailContext, record.contract.id).catch((error: unknown) => {
        console.error("[contracts] photographer signed copy was not sent:", error instanceof Error ? error.message : "error");
      }),
    ]);
    return privateJson({ ok: true, completed: signed.completed });
  });
}
