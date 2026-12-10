// /invoice/<token> — a client's invoice, opened with the private link they
// were sent. No account and no sign-in: the signed link is the access. The
// page shows what is owed and how to pay; it takes no payment and reports
// none, and opening it never marks anything paid.

import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { todayInClientSessionTimeZone } from "@/lib/clientSessions";
import { resolveInvoiceLink } from "@/lib/invoices/clientLink";
import { buildInvoiceDocument } from "@/lib/invoices/document";
import { allowInvoiceLinkRequest, isPhotographer } from "@/lib/invoices/publicAccess";
import { loadInvoiceSettings } from "@/lib/invoices/settings";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { InvoiceLinkExpired, InvoiceView } from "../InvoiceView";
import { ViewBeacon } from "../ViewBeacon";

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

export default async function InvoicePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  if (!allowInvoiceLinkRequest(headerStore)) notFound();

  const db = createSupabaseServerClient();
  const photographer = isPhotographer(cookieStore);
  const link = await resolveInvoiceLink(db, token, photographer);
  if (link.access === "denied") notFound();
  if (link.access === "expired") return <InvoiceLinkExpired />;

  const doc = buildInvoiceDocument(link.record, await loadInvoiceSettings(db), todayInClientSessionTimeZone());
  const previewNote = !link.preview ? null : doc.preview ? PREVIEW_NOTES.draft : PREVIEW_NOTES.issued;
  return (
    <>
      <InvoiceView doc={doc} pdfHref={`/api/invoice/${token}/pdf`} previewNote={previewNote} />
      {!link.preview && <ViewBeacon token={token} />}
    </>
  );
}
