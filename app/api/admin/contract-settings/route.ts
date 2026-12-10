// GET /api/admin/contract-settings — the photographer's name and email for contracts, and the email switches.
// PUT /api/admin/contract-settings — replace them.

import { NextRequest, NextResponse } from "next/server";
import { loadContractSettings, saveContractSettings } from "@/lib/contracts/settings";
import { contractSettingsSchema } from "@/lib/contracts/types";
import { adminInvoiceRoute, parseInvoiceBody } from "@/lib/invoices/http";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db }) => NextResponse.json({ settings: await loadContractSettings(db) }));
}

export function PUT(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db }) => {
    const settings = await saveContractSettings(db, await parseInvoiceBody(req, contractSettingsSchema));
    return NextResponse.json({ settings });
  });
}
