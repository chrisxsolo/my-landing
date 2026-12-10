// POST /api/contract/:token/decline — the client chooses not to sign. Only an open, unsigned contract can be declined.

import { NextRequest } from "next/server";
import { z } from "zod";
import { ContractError } from "@/lib/contracts/errors";
import { contractLinkRoute, privateJson } from "@/lib/contracts/publicRoute";
import { declineContract } from "@/lib/contracts/store";
import { clientAddress } from "@/lib/invoices/publicAccess";

export const dynamic = "force-dynamic";

const declineSchema = z.object({ reason: z.string().trim().max(1000).default("") });

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const body = declineSchema.safeParse(await req.json().catch(() => null));
  return contractLinkRoute(req, token, "decline", async ({ db, record, preview }) => {
    if (!body.success) throw new ContractError("contract_invalid_request", 400, "The request was not understood.");
    if (preview) throw new ContractError("contract_preview", 403, "You are signed in as the photographer. Open this link in a private window to act as the client.");
    await declineContract(db, record.contract.id, body.data.reason, clientAddress(req.headers));
    return privateJson({ ok: true });
  });
}
