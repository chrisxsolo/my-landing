// GET  /api/admin/contracts — every contract with where it stands, and the dashboard's counts.
// POST /api/admin/contracts — start a draft, from a booking or from a template alone. Never sends anything.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { contractMetrics, summarizeContract } from "@/lib/contracts/adminView";
import { createBlankContract, createContractForInquiry } from "@/lib/contracts/create";
import { throwContractError } from "@/lib/contracts/errors";
import { loadContractSettings } from "@/lib/contracts/settings";
import { listContractRecords } from "@/lib/contracts/store";
import { INVOICES_TABLE } from "@/lib/invoices/constants";
import { adminInvoiceRoute, parseInvoiceBody } from "@/lib/invoices/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const createSchema = z.object({
  inquiry_id: z.number().int().positive().nullable().default(null),
  template_id: z.string().uuid().nullable().default(null),
  allow_second: z.boolean().default(false),
});

export function GET(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db, today }) => {
    const [records, invoices] = await Promise.all([listContractRecords(db), db.from(INVOICES_TABLE).select("id,invoice_number").is("deleted_at", null)]);
    if (invoices.error) throwContractError("load invoice numbers", invoices.error);
    const numbers = new Map((invoices.data ?? []).map((row) => [row.id as string, row.invoice_number as number]));
    const contracts = records.map((record) => summarizeContract(record, today, numbers));
    return NextResponse.json({ contracts, metrics: contractMetrics(contracts), today });
  });
}

export function POST(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db, today }) => {
    const body = await parseInvoiceBody(req, createSchema);
    const settings = await loadContractSettings(db);
    const saved = body.inquiry_id === null
      ? await createBlankContract(db, body.template_id, today, settings)
      : await createContractForInquiry(db, body.inquiry_id, today, settings, { templateId: body.template_id, allowSecond: body.allow_second });
    return NextResponse.json({ id: saved.id, number: saved.contract_number }, { status: 201 });
  });
}
