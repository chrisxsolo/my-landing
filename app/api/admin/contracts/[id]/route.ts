// GET    /api/admin/contracts/:id — the contract, what blocks it, its signatures and history.
// PUT    /api/admin/contracts/:id — replace a draft's content (refused when the editor is stale or the contract was sent).
// POST   /api/admin/contracts/:id — read a draft's booking details again from its booking.
// DELETE /api/admin/contracts/:id — delete an unsent draft or remove a voided document.

import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { contractDetail } from "@/lib/contracts/adminView";
import { contractLinkPath } from "@/lib/contracts/clientLink";
import { refreshContractFromBooking } from "@/lib/contracts/create";
import { requireContractRecord } from "@/lib/contracts/http";
import { linkedInvoice } from "@/lib/contracts/issue";
import { loadContractSettings } from "@/lib/contracts/settings";
import { deleteContractDocument, loadContractEmails, loadContractEvents, saveContract } from "@/lib/contracts/store";
import { normalizeContractText } from "@/lib/contracts/template";
import { contractSaveSchema } from "@/lib/contracts/types";
import { adminInvoiceRoute, parseInvoiceBody } from "@/lib/invoices/http";
import { lockPracticeContractFields } from "@/lib/practice/documents";
import { resolvePracticeInbox } from "@/lib/practice/inbox";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Params = { params: Promise<{ id: string }> };

async function detailResponse(db: SupabaseClient, id: string, today: string): Promise<NextResponse> {
  const record = await requireContractRecord(db, id);
  const [settings, invoice, events, emails] = await Promise.all([
    loadContractSettings(db), linkedInvoice(db, record.contract), loadContractEvents(db, id), loadContractEmails(db, id),
  ]);
  return NextResponse.json({
    ...contractDetail(record, settings, today, invoice), events, emails, linkPath: contractLinkPath(record.contract),
    remindersEnabled: settings.reminders_enabled, photographerName: settings.photographer_name, today,
  });
}

export async function GET(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return adminInvoiceRoute(req, ({ db, today }) => detailResponse(db, id, today));
}

export async function PUT(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db, today }) => {
    const body = await parseInvoiceBody(req, contractSaveSchema);
    const { contract } = await requireContractRecord(db, id);
    // A practice contract keeps the practice client and inbox, and no booking, whatever was sent.
    const fields = contract.is_practice ? lockPracticeContractFields(body.fields, contract, await resolvePracticeInbox()) : body.fields;
    await saveContract(db, id, body.expected_revision, { ...fields, body: normalizeContractText(fields.body) });
    return detailResponse(db, id, today);
  });
}

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db, today }) => {
    await refreshContractFromBooking(db, await requireContractRecord(db, id), today, await loadContractSettings(db));
    return detailResponse(db, id, today);
  });
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return adminInvoiceRoute(req, async ({ db }) => {
    await requireContractRecord(db, id);
    await deleteContractDocument(db, id);
    return NextResponse.json({ ok: true });
  });
}
