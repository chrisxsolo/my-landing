// GET  /api/admin/contract-templates — every template, archived ones last, with the fields a template can use.
// POST /api/admin/contract-templates — add a template.

import { NextRequest, NextResponse } from "next/server";
import { createTemplate, listTemplates } from "@/lib/contracts/templates";
import { contractTemplateSchema } from "@/lib/contracts/types";
import { CONTRACT_FIELDS } from "@/lib/contracts/variables";
import { adminInvoiceRoute, parseInvoiceBody } from "@/lib/invoices/http";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db }) => NextResponse.json({ templates: await listTemplates(db), fields: CONTRACT_FIELDS }));
}

export function POST(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db }) => {
    const template = await createTemplate(db, await parseInvoiceBody(req, contractTemplateSchema));
    return NextResponse.json({ template }, { status: 201 });
  });
}
