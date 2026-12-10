// POST /api/admin/invoices/:id/email
//   { action: "preview", kind, subject?, message? } — the email as it would go out. Sends nothing.
//   { action: "send", kind, idempotency_key, subject, message, confirm_resend } — sends it, once.
// An invoice is only ever emailed by this explicit request from the signed-in photographer.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { INVOICE_EMAIL_KINDS } from "@/lib/invoices/email";
import { previewInvoiceEmail, sendInvoiceEmail, type EmailContext } from "@/lib/invoices/emailSend";
import { adminInvoiceRoute, parseInvoiceBody, placesForChecks, requireInvoiceRecord } from "@/lib/invoices/http";
import { siteOriginFor } from "@/lib/invoices/origin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const subject = z.string().trim().min(1, "The email needs a subject.").max(200);
const message = z.string().trim().min(1, "The email needs a message.").max(4000);
const emailSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("preview"), kind: z.enum(INVOICE_EMAIL_KINDS), subject: subject.optional(), message: message.optional() }),
  z.object({
    action: z.literal("send"), kind: z.enum(INVOICE_EMAIL_KINDS), idempotency_key: z.string().uuid("The email request was incomplete. Try again."),
    subject, message, confirm_resend: z.boolean().default(false),
  }),
]);

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db, today }) => {
    const body = await parseInvoiceBody(req, emailSchema);
    const record = await requireInvoiceRecord(db, id);
    const context: EmailContext = { db, today, origin: siteOriginFor(req), places: await placesForChecks(db) };
    if (body.action === "send") {
      const result = await sendInvoiceEmail(context, record, body);
      // "Already sent once, confirm to send again" is an answer, not a failure: only real errors carry an error status.
      return NextResponse.json(result);
    }
    const edits = body.subject && body.message ? { subject: body.subject, message: body.message } : undefined;
    const preview = await previewInvoiceEmail(context, record, body.kind, edits);
    return NextResponse.json({ to: preview.email.to, subject: preview.email.subject, message: preview.email.message, html: preview.email.html, problems: preview.problems, lastSentAt: preview.lastSentAt });
  });
}
