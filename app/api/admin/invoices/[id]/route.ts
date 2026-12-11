// GET    /api/admin/invoices/:id — the invoice, its standing, what blocks it, its history.
// PUT    /api/admin/invoices/:id — replace its content (refused when the editor is stale).
// POST   /api/admin/invoices/:id — recalculate a draft from its booking.
// DELETE /api/admin/invoices/:id — delete an unsent draft or remove a voided document.

import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { invoiceDetail } from "@/lib/invoices/adminView";
import { contentForInquiry } from "@/lib/invoices/create";
import { InvoiceError } from "@/lib/invoices/errors";
import { adminInvoiceRoute, parseInvoiceBody, placesForChecks, requireInvoiceRecord } from "@/lib/invoices/http";
import { loadPaymentReports, reportsOr } from "@/lib/invoices/paymentReports";
import { loadInvoiceSettings, paymentSettingsProblems } from "@/lib/invoices/settings";
import { deleteInvoiceDocument, loadInvoiceEmails, loadInvoiceEvents, loadUnattachedPayments, saveInvoice } from "@/lib/invoices/store";
import { invoiceSaveSchema } from "@/lib/invoices/types";
import { lockPracticeInvoiceFields } from "@/lib/practice/documents";
import { resolvePracticeInbox } from "@/lib/practice/inbox";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Params = { params: Promise<{ id: string }> };

async function detailResponse(db: SupabaseClient, id: string, today: string): Promise<NextResponse> {
  const record = await requireInvoiceRecord(db, id);
  const [places, events, emails, unattached, settings, reports] = await Promise.all([
    placesForChecks(db), loadInvoiceEvents(db, id), loadInvoiceEmails(db, id),
    loadUnattachedPayments(db, record.invoice.inquiry_id), loadInvoiceSettings(db), reportsOr(loadPaymentReports(db, id), [], "admin invoice"),
  ]);
  return NextResponse.json({
    ...invoiceDetail(record, today, places), events, emails, unattached, reports,
    // A practice invoice shows placeholder payment details, so it never waits for the real ones.
    settingsProblems: record.invoice.is_practice ? [] : paymentSettingsProblems(settings),
    remindersEnabled: settings.reminders_enabled, today,
  });
}

export async function GET(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return adminInvoiceRoute(req, ({ db, today }) => detailResponse(db, id, today));
}

export async function PUT(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db, today }) => {
    const body = await parseInvoiceBody(req, invoiceSaveSchema);
    const { invoice } = await requireInvoiceRecord(db, id);
    // A practice invoice keeps the practice client and inbox, and no booking, whatever was sent.
    const fields = invoice.is_practice ? lockPracticeInvoiceFields(body.fields, invoice, await resolvePracticeInbox()) : body.fields;
    await saveInvoice(db, id, body.expected_revision, { fields, items: body.items, schedule: body.schedule });
    return detailResponse(db, id, today);
  });
}

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db, today }) => {
    const { invoice } = await requireInvoiceRecord(db, id);
    if (invoice.status !== "draft") throw new InvoiceError("invoice_not_draft", 409, "Only a draft can be recalculated from its booking.");
    if (!invoice.inquiry_id) throw new InvoiceError("invoice_no_booking", 400, "This invoice is not linked to a booking.");
    const content = await contentForInquiry(db, invoice.inquiry_id, today, await loadInvoiceSettings(db));
    await saveInvoice(db, id, invoice.revision, { ...content, fields: { ...content.fields, internal_notes: invoice.internal_notes } });
    return detailResponse(db, id, today);
  });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db }) => {
    await requireInvoiceRecord(db, id);
    await deleteInvoiceDocument(db, id);
    return NextResponse.json({ ok: true });
  });
}
