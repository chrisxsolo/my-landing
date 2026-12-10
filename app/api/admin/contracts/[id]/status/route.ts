// POST /api/admin/contracts/:id/status — issue a draft, void a contract, replace its client link,
// or start the draft that will replace it. Issuing makes the client link work. It does not email anyone.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createReplacementContract } from "@/lib/contracts/create";
import { requireContractRecord } from "@/lib/contracts/http";
import { issueDraftContract } from "@/lib/contracts/issue";
import { loadContractSettings } from "@/lib/contracts/settings";
import { rotateContractLink, voidContract } from "@/lib/contracts/store";
import { adminInvoiceRoute, parseInvoiceBody } from "@/lib/invoices/http";
import { assertPracticeRecipient } from "@/lib/practice/inbox";

export const dynamic = "force-dynamic";

const statusSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("issue") }),
  z.object({ action: z.literal("void"), reason: z.string().trim().min(3, "Say why the contract is being voided.").max(500) }),
  z.object({ action: z.literal("rotate_link") }),
  z.object({ action: z.literal("replace") }),
]);

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db, today }) => {
    const body = await parseInvoiceBody(req, statusSchema);
    const record = await requireContractRecord(db, id);
    // A practice contract's link is only ever opened for the photographer's own inbox.
    if (body.action === "issue" && record.contract.is_practice && record.contract.status === "draft") await assertPracticeRecipient(record.contract.client_email);
    if (body.action === "issue") await issueDraftContract(db, record, await loadContractSettings(db), today);
    if (body.action === "void") await voidContract(db, id, body.reason);
    if (body.action === "rotate_link") await rotateContractLink(db, id);
    if (body.action === "replace") {
      const replacement = await createReplacementContract(db, record);
      return NextResponse.json({ ok: true, replacementId: replacement.id }, { status: 201 });
    }
    return NextResponse.json({ ok: true });
  });
}
