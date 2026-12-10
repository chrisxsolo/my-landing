// POST /api/admin/invoices/:id/payments — record a payment the photographer has verified,
// reverse one recorded by mistake, or apply a payment already in the ledger.
// Nothing a client does reaches this route.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminInvoiceRoute, parseInvoiceBody, requireInvoiceRecord } from "@/lib/invoices/http";
import { attachInvoicePayment, recordInvoicePayment, reverseInvoicePayment } from "@/lib/invoices/payments";
import { recordPaymentSchema, reversePaymentSchema } from "@/lib/invoices/types";

export const dynamic = "force-dynamic";

const paymentSchema = z.discriminatedUnion("action", [
  recordPaymentSchema.extend({ action: z.literal("record") }),
  reversePaymentSchema.extend({ action: z.literal("reverse") }),
  z.object({ action: z.literal("attach"), payment_id: z.number().int().positive() }),
]);

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db }) => {
    const body = await parseInvoiceBody(req, paymentSchema);
    const record = await requireInvoiceRecord(db, id);
    if (body.action === "record") {
      const result = await recordInvoicePayment(db, record, body);
      // A possible duplicate is a question back to the photographer, not a failure: only real errors carry an error status.
      return NextResponse.json(result);
    }
    if (body.action === "reverse") return NextResponse.json(await reverseInvoicePayment(db, id, body.payment_id, body.reason));
    await attachInvoicePayment(db, id, body.payment_id);
    return NextResponse.json({ ok: true });
  });
}
