import { NextRequest, NextResponse } from "next/server";
import { adminInvoiceRoute } from "@/lib/invoices/http";
import { InvoiceError } from "@/lib/invoices/errors";
import { loadInvoiceRecord } from "@/lib/invoices/store";
import { loadInvoiceSettings } from "@/lib/invoices/settings";
import { siteOriginFor } from "@/lib/invoices/origin";
import { rawMimeMessage } from "@/lib/invoices/mime";
import { PRIVATE_DOCUMENT_HEADERS } from "@/lib/invoices/publicAccess";
import { emailParagraphs } from "@/lib/clientDocumentEmail";
import { bookingPath } from "@/lib/bookingJourney/access";
import { PREPARATION_TABLE } from "@/lib/bookingBundles/schema";
import { checked } from "@/lib/bookingBundles/store";

export const dynamic = "force-dynamic";
export function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return adminInvoiceRoute(req, async ({ db }) => {
    const { id } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new InvoiceError("bundle_not_found", 404, "Preparation draft not found.");
    const row = checked(await db.from(PREPARATION_TABLE).select("invoice_id,client_email,prep_subject,prep_message").eq("id", id).maybeSingle());
    if (!row?.invoice_id) throw new InvoiceError("bundle_not_found", 404, "Preparation draft is unavailable because its invoice was removed.");
    const [record, settings] = await Promise.all([loadInvoiceRecord(db, row.invoice_id), loadInvoiceSettings(db)]);
    if (!record || record.invoice.is_practice || record.invoice.status === "void") throw new InvoiceError("bundle_not_found", 404, "Preparation draft is unavailable.");
    const invoice = record.invoice;
    if (invoice.client_email.trim().toLowerCase() !== row.client_email.trim().toLowerCase()) throw new InvoiceError("bundle_client_changed", 409, "The invoice recipient changed. Review preparation details before creating a new email draft.");
    const active = invoice.status === "sent" && (!invoice.link_expires_at || Date.parse(invoice.link_expires_at) > Date.now());
    const text = `${row.prep_message}${active ? `\n\nYour booking and session questionnaire:\n${siteOriginFor(req)}${bookingPath(invoice)}` : ""}`;
    const raw = rawMimeMessage({ fromName: settings.business_name, fromEmail: settings.contact_email, to: invoice.client_email, subject: row.prep_subject, text, html: emailParagraphs(text) });
    return new NextResponse(`X-Unsent: 1\r\n${Buffer.from(raw, "base64url").toString("utf8")}`, { headers: {
      ...PRIVATE_DOCUMENT_HEADERS, "Content-Type": "message/rfc822", "Content-Disposition": 'attachment; filename="session-preparation.eml"',
    } });
  });
}
