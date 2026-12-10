// POST /api/admin/invoices/:id/status — issue a draft, void an invoice, or replace its client link.
// Issuing makes the client link work. It does not email anyone.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkOf } from "@/lib/invoices/adminView";
import { InvoiceError } from "@/lib/invoices/errors";
import { adminInvoiceRoute, parseInvoiceBody, placesForChecks, requireInvoiceRecord, type InvoiceRouteContext } from "@/lib/invoices/http";
import { loadInvoiceSettings, paymentSettingsProblems } from "@/lib/invoices/settings";
import { issueInvoice, rotateInvoiceLink, voidInvoice } from "@/lib/invoices/store";
import { assertPracticeRecipient } from "@/lib/practice/inbox";

export const dynamic = "force-dynamic";

const statusSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("issue") }),
  z.object({ action: z.literal("void"), reason: z.string().trim().min(3, "Say why the invoice is being voided.").max(500) }),
  z.object({ action: z.literal("rotate_link") }),
]);

/** Refuses to issue an invoice that still has a blocker, or before any payment method is set up. */
async function issueChecked({ db, today }: InvoiceRouteContext, id: string): Promise<void> {
  const record = await requireInvoiceRecord(db, id);
  if (record.invoice.status === "draft") {
    const [places, settings] = await Promise.all([placesForChecks(db), loadInvoiceSettings(db)]);
    // A practice invoice shows placeholder payment details, so it does not wait for the real ones.
    const problems = [...checkOf(record, today, places).blockers, ...(record.invoice.is_practice ? [] : paymentSettingsProblems(settings))];
    if (problems.length) throw new InvoiceError("invoice_blocked", 400, problems[0]);
    // Its link is only ever opened for the photographer's own inbox.
    if (record.invoice.is_practice) await assertPracticeRecipient(record.invoice.client_email);
  }
  await issueInvoice(db, id);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminInvoiceRoute(req, async (context) => {
    const body = await parseInvoiceBody(req, statusSchema);
    await requireInvoiceRecord(context.db, id);
    if (body.action === "issue") await issueChecked(context, id);
    if (body.action === "void") await voidInvoice(context.db, id, body.reason);
    if (body.action === "rotate_link") await rotateInvoiceLink(context.db, id);
    return NextResponse.json({ ok: true });
  });
}
