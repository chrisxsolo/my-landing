// GET  /api/admin/practice — the practice client: its inbox and its documents.
// POST /api/admin/practice — start (or reopen) a practice invoice or contract, or clear the practice documents.
// Nothing here issues a document or emails anyone.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminInvoiceRoute, parseInvoiceBody } from "@/lib/invoices/http";
import { PRACTICE_CLIENT_NAME } from "@/lib/practice/constants";
import { listPracticeDocuments, resetPracticeDocuments, startPracticeContract, startPracticeInvoice } from "@/lib/practice/documents";
import { requirePracticeInbox, resolvePracticeInbox } from "@/lib/practice/inbox";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), kind: z.enum(["invoice", "contract"]), fresh: z.boolean().default(false) }),
  z.object({ action: z.literal("reset") }),
]);

export function GET(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db }) => {
    const [inbox, documents] = await Promise.all([resolvePracticeInbox(), listPracticeDocuments(db)]);
    return NextResponse.json({ clientName: PRACTICE_CLIENT_NAME, inbox, ...documents });
  });
}

export function POST(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db, today }) => {
    const body = await parseInvoiceBody(req, actionSchema);
    if (body.action === "reset") return NextResponse.json(await resetPracticeDocuments(db));
    // The recipient is never read from the request: it is the connected Gmail address or nothing.
    const inbox = await requirePracticeInbox();
    const started = body.kind === "invoice" ? await startPracticeInvoice(db, today, inbox, body.fresh) : await startPracticeContract(db, today, inbox, body.fresh);
    return NextResponse.json(started, { status: started.reused ? 200 : 201 });
  });
}
