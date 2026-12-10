// POST /api/admin/contracts/:id/email
//   { action: "preview", kind, subject?, message? } — the email as it would go out. Sends nothing.
//   { action: "send", kind, idempotency_key, subject, message, confirm_resend } — sends it, once.
// A contract is only ever emailed by this explicit request from the signed-in photographer.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { CONTRACT_EMAIL_KINDS } from "@/lib/contracts/constants";
import { previewContractEmail, sendContractEmail } from "@/lib/contracts/emailSend";
import { requireContractRecord } from "@/lib/contracts/http";
import { contractEmailSchema } from "@/lib/contracts/types";
import { adminInvoiceRoute, parseInvoiceBody } from "@/lib/invoices/http";
import { siteOriginFor } from "@/lib/invoices/origin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const emailSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("preview"), kind: z.enum(CONTRACT_EMAIL_KINDS),
    subject: z.string().trim().min(1).max(200).optional(), message: z.string().trim().min(1).max(4000).optional(),
  }),
  contractEmailSchema.extend({ action: z.literal("send") }),
]);

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db, today }) => {
    const body = await parseInvoiceBody(req, emailSchema);
    const record = await requireContractRecord(db, id);
    const context = { db, today, origin: siteOriginFor(req) };
    // "Already sent once, confirm to send again" is an answer, not a failure: only real errors carry an error status.
    if (body.action === "send") return NextResponse.json(await sendContractEmail(context, record, body));
    const edits = body.subject && body.message ? { subject: body.subject, message: body.message } : undefined;
    const preview = await previewContractEmail(context, record, body.kind, edits);
    return NextResponse.json({ to: preview.email.to, subject: preview.email.subject, message: preview.email.message, html: preview.email.html, problems: preview.problems, lastSentAt: preview.lastSentAt });
  });
}
