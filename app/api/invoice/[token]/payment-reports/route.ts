// POST /api/invoice/:token/payment-reports — a client says they sent a payment.
//
// It saves the client's claim and tells the studio. It records no payment:
// the invoice balance, the ledger and the booking are untouched until the
// photographer verifies the money and records it in the admin.
//
// Only this route's POST files a report. Opening the invoice, choosing a
// method, copying details or opening Venmo never does.

import { after, NextRequest, NextResponse } from "next/server";
import { todayInClientSessionTimeZone } from "@/lib/clientSessions";
import { resolveInvoiceLink } from "@/lib/invoices/clientLink";
import { InvoiceError } from "@/lib/invoices/errors";
import { deliverPaymentReportNotice } from "@/lib/invoices/paymentReportNotifications";
import { loadPaymentReports, paymentReportsEnabled, publicPaymentReports, submitPaymentReport } from "@/lib/invoices/paymentReports";
import {
  allowInvoiceLinkRequest, allowPaymentReportRequest, isPhotographer, isSameOriginJsonRequest, PRIVATE_DOCUMENT_HEADERS,
} from "@/lib/invoices/publicAccess";
import { loadInvoiceSettings } from "@/lib/invoices/settings";
import { paymentReportSchema, type PaymentReportInput } from "@/lib/invoices/types";
import { createSupabaseServerClient } from "@/lib/supabaseServer";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY_CHARS = 2000;

const answer = (body: unknown, status: number) => NextResponse.json(body, { status, headers: PRIVATE_DOCUMENT_HEADERS });
const refuse = (status: number, code: string, error: string) => answer({ error, code }, status);
/** A link that does not open anything is answered exactly like an invoice that does not exist. */
const notFound = () => new NextResponse(null, { status: 404, headers: PRIVATE_DOCUMENT_HEADERS });

async function readReport(req: NextRequest): Promise<PaymentReportInput> {
  const text = await req.text();
  if (text.length > MAX_BODY_CHARS) throw new InvoiceError("payment_report_too_large", 413, "That report is too long.");
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  const parsed = paymentReportSchema.safeParse(json);
  if (parsed.success) return parsed.data;
  throw new InvoiceError("payment_report_invalid", 400, parsed.error.issues[0]?.message ?? "The report was not understood.");
}

/** Everything that is decided before the link is looked at. Null when the request may go on. */
function refusal(req: NextRequest): NextResponse | null {
  if (!isSameOriginJsonRequest(req.headers, req.nextUrl.host)) return notFound();
  if (!allowInvoiceLinkRequest(req.headers) || !allowPaymentReportRequest(req.headers)) {
    return refuse(429, "payment_report_rate_limited", "Too many attempts. Wait a few minutes and try again.");
  }
  if (!paymentReportsEnabled()) return refuse(503, "payment_report_unavailable", "Payment reports are turned off right now. Contact the studio.");
  // The photographer looking at a client's page is not the client paying.
  if (isPhotographer(req.cookies)) {
    return refuse(403, "payment_report_preview", "You are signed in as the photographer, so nothing was reported. Open the link in a private window to test it.");
  }
  return null;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const refused = refusal(req);
  if (refused) return refused;
  try {
    const input = await readReport(req);
    const db = createSupabaseServerClient();
    // Never the admin preview: a report is only ever accepted through the client's own link.
    const link = await resolveInvoiceLink(db, token, false);
    if (link.access === "denied") return notFound();
    if (link.access === "expired") return refuse(410, "payment_report_link_invalid", "This invoice link has expired. Reply to the studio for a fresh one.");

    const settings = await loadInvoiceSettings(db);
    const { outcome, report } = await submitPaymentReport(db, link.record, settings, input, todayInClientSessionTimeZone());
    // One notice per new report, sent once the answer is on its way. A repeat or a duplicate sends nothing.
    if (outcome === "created") {
      after(() => deliverPaymentReportNotice(db, report.id).catch((error: unknown) => {
        console.error("[invoices] payment report notice failed:", error instanceof Error ? error.message : "error");
      }));
    }
    const reports = publicPaymentReports(await loadPaymentReports(db, link.record.invoice.id));
    return answer({ outcome, reports }, outcome === "created" ? 201 : 200);
  } catch (error) {
    if (error instanceof InvoiceError) return error.code === "invoice_not_found" ? notFound() : refuse(error.status, error.code, error.message);
    console.error("[invoices] payment report failed:", error instanceof Error ? error.name : "error");
    return refuse(500, "payment_report_failed", "Your report could not be saved. Nothing was sent to the studio. Try again.");
  }
}
