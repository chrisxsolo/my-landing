// /invoice/<token> — a client's invoice, opened with the private link they
// were sent. No account and no sign-in: the signed link is the access. The
// page shows what is owed and how to pay. It takes no payment, and opening it
// never reports one or marks anything paid: a client reports a payment only
// by pressing "Notify studio", and even that changes no balance.

import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { todayInClientSessionTimeZone } from "@/lib/clientSessions";
import { resolveInvoiceLink } from "@/lib/invoices/clientLink";
import { buildInvoiceDocument } from "@/lib/invoices/document";
import { loadPaymentReports, paymentReportsEnabled, publicPaymentReports, reportsOr, type PublicPaymentReports } from "@/lib/invoices/paymentReports";
import type { InvoicePaymentReportRow } from "@/lib/invoices/types";
import { allowInvoiceLinkRequest, isPhotographer } from "@/lib/invoices/publicAccess";
import { loadInvoiceSettings } from "@/lib/invoices/settings";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { InvoiceLinkExpired, InvoiceView } from "../InvoiceView";
import type { PayMode } from "../reportPaymentState";
import { ViewBeacon } from "../ViewBeacon";
import { bookingPath } from "@/lib/bookingJourney/access";
import { JourneyNavigation } from "@/app/booking/JourneyNavigation";
import { RecoverDocument } from "@/app/booking/RecoverDocument";

export const dynamic = "force-dynamic";

// The title never names the client or the invoice: it ends up in browser
// history and link previews.
export const metadata: Metadata = {
  title: "Your invoice",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false, noimageindex: true } },
  referrer: "no-referrer",
  openGraph: null,
  twitter: null,
};

const PREVIEW_NOTES = {
  draft: "Draft preview. Only you can open this; the client's link starts working when the invoice is issued.",
  issued: "You are signed in as the photographer. This is exactly what the client sees; your visit is not counted as theirs.",
} as const;

const NO_REPORTS: PublicPaymentReports = { pending: [], closed: null, canReport: false };

/** Pay and report actions work only for the client, on an issued invoice. A practice invoice never has a payment link or takes a payment report. */
function payModeFor(preview: boolean, draft: boolean, reportsOn: boolean, practice: boolean): PayMode {
  if (practice) return "practice";
  if (draft) return "draft_preview";
  if (preview) return "photographer_preview";
  return reportsOn ? "live" : "reports_off";
}

export default async function InvoicePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  if (!allowInvoiceLinkRequest(headerStore)) notFound();

  const db = createSupabaseServerClient();
  const photographer = isPhotographer(cookieStore);
  const link = await resolveInvoiceLink(db, token, photographer);
  if (link.access === "denied") notFound();
  if (link.access === "expired") return <InvoiceLinkExpired recovery={<RecoverDocument scope="invoice" token={token} />} />;

  const draft = link.record.invoice.status === "draft";
  const reporting = paymentReportsEnabled() && link.record.invoice.is_practice !== true;
  const [settings, reportRows] = await Promise.all([
    loadInvoiceSettings(db),
    draft || link.record.invoice.is_practice ? [] : reportsOr<InvoicePaymentReportRow[] | null>(loadPaymentReports(db, link.record.invoice.id), null, "client page"),
  ]);
  const doc = buildInvoiceDocument(link.record, settings, todayInClientSessionTimeZone());
  const previewNote = !link.preview ? null : doc.preview ? PREVIEW_NOTES.draft : PREVIEW_NOTES.issued;
  const reports = reportRows && !draft ? publicPaymentReports(reportRows) : NO_REPORTS;
  return (
    <>
      <InvoiceView doc={doc} pdfHref={`/api/invoice/${token}/pdf`} previewNote={previewNote} token={token} reports={reports} payMode={payModeFor(link.preview, draft, reporting && reportRows !== null, doc.practice)}
        verificationUnavailable={!draft && !doc.practice && reportRows === null}
        journey={<JourneyNavigation href={!draft && !doc.practice && link.record.invoice.status === "sent" ? bookingPath(link.record.invoice) : undefined} />} />
      {!link.preview && <ViewBeacon token={token} />}
    </>
  );
}
