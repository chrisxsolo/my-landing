// GET  /api/admin/invoices — every invoice with where it stands, and the dashboard's totals.
// POST /api/admin/invoices — start a draft, blank or priced from a booking. Never sends anything.

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { invoiceMetrics, summarizeInvoice } from "@/lib/invoices/adminView";
import { createBlankInvoice, createInvoiceForInquiry } from "@/lib/invoices/create";
import { adminInvoiceRoute, parseInvoiceBody, placesForChecks } from "@/lib/invoices/http";
import { pendingReportCounts, reportsOr } from "@/lib/invoices/paymentReports";
import { loadInvoiceSettings, paymentSettingsProblems } from "@/lib/invoices/settings";
import { listInvoiceRecords } from "@/lib/invoices/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const createSchema = z.object({
  inquiry_id: z.number().int().positive().nullable().default(null),
  allow_second: z.boolean().default(false),
});

export function GET(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db, today }) => {
    const [records, places, settings, reported] = await Promise.all([
      listInvoiceRecords(db), placesForChecks(db), loadInvoiceSettings(db), reportsOr(pendingReportCounts(db), new Map<string, number>(), "admin list"),
    ]);
    const invoices = records.map((record) => summarizeInvoice(record, today, places, reported.get(record.invoice.id) ?? 0));
    return NextResponse.json({
      invoices, metrics: invoiceMetrics(records, invoices, today), settingsProblems: paymentSettingsProblems(settings), today,
    });
  });
}

export function POST(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db, today }) => {
    const body = await parseInvoiceBody(req, createSchema);
    const settings = await loadInvoiceSettings(db);
    const saved = body.inquiry_id === null
      ? await createBlankInvoice(db, today, settings)
      : await createInvoiceForInquiry(db, body.inquiry_id, today, settings, body.allow_second);
    return NextResponse.json({ id: saved.id, number: saved.invoice_number }, { status: 201 });
  });
}
