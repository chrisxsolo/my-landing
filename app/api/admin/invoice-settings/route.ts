// GET /api/admin/invoice-settings — the studio's invoice and payment settings.
// PUT /api/admin/invoice-settings — replace them. Every payment detail is typed here by the photographer.

import { NextRequest, NextResponse } from "next/server";
import { adminInvoiceRoute, parseInvoiceBody } from "@/lib/invoices/http";
import { loadInvoiceSettings, paymentSettingsProblems, saveInvoiceSettings } from "@/lib/invoices/settings";
import { invoiceSettingsSchema } from "@/lib/invoices/types";

export const dynamic = "force-dynamic";

export function GET(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db }) => {
    const settings = await loadInvoiceSettings(db);
    return NextResponse.json({ settings, problems: paymentSettingsProblems(settings) });
  });
}

export function PUT(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db }) => {
    const settings = await saveInvoiceSettings(db, await parseInvoiceBody(req, invoiceSettingsSchema));
    return NextResponse.json({ settings, problems: paymentSettingsProblems(settings) });
  });
}
