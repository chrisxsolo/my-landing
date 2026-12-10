// POST /api/contract/:token/sign — the client's signature. It needs the grant their emailed code produced,
// their consent to electronic records, their stated intent to sign, and the fingerprint of the text they read.

import { NextRequest } from "next/server";
import { sendAutomaticConfirmation } from "@/lib/contracts/emailSend";
import { ContractError } from "@/lib/contracts/errors";
import { completedContractPdf } from "@/lib/contracts/finalPdf";
import { signingEvidence } from "@/lib/contracts/http";
import { loadBranding } from "@/lib/contracts/issue";
import { contractLinkRoute, privateJson } from "@/lib/contracts/publicRoute";
import { loadContractSettings } from "@/lib/contracts/settings";
import { signAsClient } from "@/lib/contracts/signing";
import { loadContractRecord } from "@/lib/contracts/store";
import { clientSignSchema } from "@/lib/contracts/types";
import { siteOriginFor } from "@/lib/invoices/origin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const body = clientSignSchema.safeParse(await req.json().catch(() => null));
  return contractLinkRoute(req, token, "sign", async ({ db, record, preview, today }) => {
    if (!body.success) throw new ContractError("contract_invalid_request", 400, body.error.issues[0]?.message ?? "The request was not understood.");
    if (preview) throw new ContractError("contract_preview", 403, "You are signed in as the photographer. Open this link in a private window to sign as the client.");
    const [settings, business] = await Promise.all([loadContractSettings(db), loadBranding(db)]);
    const signed = await signAsClient({ db, today, businessName: business.name }, record, body.data, signingEvidence(req.headers));
    // The signature is recorded. Storing the PDF and the optional confirmation follow, and neither can undo it.
    const current = signed.completed ? await loadContractRecord(db, record.contract.id) : null;
    if (current) {
      await completedContractPdf({ db, today, settings, business }, current)
        .catch((error: unknown) => console.error("[contracts] completed PDF was not stored yet:", error instanceof Error ? error.name : "error"));
    }
    await sendAutomaticConfirmation({ db, today, origin: siteOriginFor(req) }, record.contract.id, "signed");
    return privateJson({ ok: true, completed: signed.completed });
  });
}
