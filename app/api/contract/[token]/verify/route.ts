// POST /api/contract/:token/verify
//   { action: "start" } — emails a one-time code to the address on the contract, and nowhere else.
//   { action: "confirm", code } — checks it; a right code returns the grant that lets the client sign once.
// The photographer's preview cannot verify or sign as the client.

import { NextRequest } from "next/server";
import { z } from "zod";
import { CODE_DIGITS } from "@/lib/contracts/constants";
import { ContractError } from "@/lib/contracts/errors";
import { contractLinkRoute, privateJson } from "@/lib/contracts/publicRoute";
import { confirmVerification, startVerification } from "@/lib/contracts/verification";
import { siteOriginFor } from "@/lib/invoices/origin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const verifySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("confirm"), code: z.string().trim().regex(new RegExp(`^\\d{${CODE_DIGITS}}$`), `Enter the ${CODE_DIGITS}-digit code from the email.`) }),
]);

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const body = verifySchema.safeParse(await req.json().catch(() => null));
  return contractLinkRoute(req, token, "verify", async ({ db, record, preview, today }) => {
    if (!body.success) throw new ContractError("contract_invalid_request", 400, body.error.issues[0]?.message ?? "The request was not understood.");
    if (preview) throw new ContractError("contract_preview", 403, "You are signed in as the photographer. Open this link in a private window to sign as the client.");
    if (body.data.action === "start") return privateJson(await startVerification({ db, today, origin: siteOriginFor(req) }, record));
    return privateJson(await confirmVerification(db, record, body.data.code, today));
  });
}
