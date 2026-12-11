import { NextRequest, NextResponse } from "next/server";
import { adminInvoiceRoute, parseInvoiceBody, placesForChecks } from "@/lib/invoices/http";
import { siteOriginFor } from "@/lib/invoices/origin";
import { reminderRequestSchema } from "@/lib/admin/documentReminders";
import { loadReminder, sendReviewedReminder } from "@/lib/admin/reminderService";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db, today }) => {
    const body = await parseInvoiceBody(req, reminderRequestSchema);
    const context = { db, today, origin: siteOriginFor(req), places: await placesForChecks(db) };
    if (body.action === "send") return NextResponse.json(await sendReviewedReminder(context, body));
    const previews = [];
    for (const id of [...new Set(body.ids)]) previews.push((await loadReminder(context, body.type, id)).preview);
    return NextResponse.json({ previews }, { headers: { "Cache-Control": "private, no-store" } });
  });
}
