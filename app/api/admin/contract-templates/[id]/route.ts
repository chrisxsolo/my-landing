// GET  /api/admin/contract-templates/:id — the template and every earlier wording of it.
// PUT  /api/admin/contract-templates/:id — save an edit as the next version (refused when the editor is stale).
// POST /api/admin/contract-templates/:id — duplicate, archive or restore it. A template is never deleted.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ContractError } from "@/lib/contracts/errors";
import { isUuid } from "@/lib/contracts/http";
import { duplicateTemplate, listTemplateVersions, loadTemplate, setTemplateArchived, updateTemplate } from "@/lib/contracts/templates";
import { contractTemplateSchema } from "@/lib/contracts/types";
import { adminInvoiceRoute, parseInvoiceBody } from "@/lib/invoices/http";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const updateSchema = contractTemplateSchema.extend({ expected_version: z.number().int().min(1) });
const actionSchema = z.object({ action: z.enum(["duplicate", "archive", "restore"]) });

function requireId(id: string): string {
  if (!isUuid(id)) throw new ContractError("contract_template_not_found", 404, "That template was not found.");
  return id;
}

export async function GET(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db }) => {
    const [template, versions] = await Promise.all([loadTemplate(db, requireId(id)), listTemplateVersions(db, requireId(id))]);
    return NextResponse.json({ template, versions });
  });
}

export async function PUT(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db }) => {
    const { expected_version, ...input } = await parseInvoiceBody(req, updateSchema);
    return NextResponse.json({ template: await updateTemplate(db, requireId(id), expected_version, input) });
  });
}

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db }) => {
    const { action } = await parseInvoiceBody(req, actionSchema);
    if (action === "duplicate") return NextResponse.json({ template: await duplicateTemplate(db, requireId(id)) }, { status: 201 });
    await loadTemplate(db, requireId(id));
    await setTemplateArchived(db, id, action === "archive");
    return NextResponse.json({ ok: true });
  });
}
