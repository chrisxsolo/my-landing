// POST /api/admin/invoices/:id/duplicate — a new draft copied from this
// invoice. Nothing is issued or emailed, and no payment comes along.

import { NextRequest, NextResponse } from "next/server";
import { duplicateInvoice } from "@/lib/invoices/create";
import { adminInvoiceRoute, requireInvoiceRecord } from "@/lib/invoices/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db, today }) => {
    const copy = await duplicateInvoice(db, await requireInvoiceRecord(db, id), today);
    return NextResponse.json({ id: copy.id, number: copy.invoice_number }, { status: 201 });
  });
}
