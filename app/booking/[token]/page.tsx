import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { resolveBookingInvoice } from "@/lib/bookingJourney/access";
import { loadBookingJourney } from "@/lib/bookingJourney/load";
import { invoiceLinkPath } from "@/lib/invoices/clientLink";
import { allowInvoiceLinkRequest, isPhotographer } from "@/lib/invoices/publicAccess";
import { loadInvoiceSettings } from "@/lib/invoices/settings";
import { formatCents } from "@/lib/invoices/money";
import { formatLongDate } from "@/lib/invoices/document";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { DocumentStyles } from "@/app/components/client-documents/DocumentStyles";
import { DocumentFooter, DocumentHero } from "@/app/components/client-documents/DocumentShell";
import SessionCard from "@/app/components/session-card";
import { C } from "@/lib/colors";
import { loadBookingPreparation } from "@/lib/bookingBundles/preparation";
import Questionnaire from "../Questionnaire";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your photography session", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function BookingPage({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, cookieStore, headerStore] = await Promise.all([params, cookies(), headers()]);
  if (!allowInvoiceLinkRequest(headerStore)) notFound();
  const db = createSupabaseServerClient();
  const link = await resolveBookingInvoice(db, token, isPhotographer(cookieStore));
  if (link.access === "denied") notFound();
  if (link.access === "expired") return <main className="p-8"><h1>This session link has expired</h1><p>Open your client portal or reply to the studio for access.</p><a href="/dashboard">Open client portal</a></main>;
  const [journey, settings, preparation] = await Promise.all([loadBookingJourney(db, link.record), loadInvoiceSettings(db), loadBookingPreparation(db, link.record.invoice.id)]);
  const { invoice } = link.record;
  return <div className="doc-root"><DocumentStyles />
    <DocumentHero business={settings.business_name} name={invoice.client_name.split(" ")[0]} image={settings.banner_image_url || "/images/documents/coast.jpg"}>{journey.state.title}</DocumentHero>
    <main className="doc-content">
      {link.preview && <p role="status">Photographer preview. Client actions are available only from the client view.</p>}
      <section className="doc-card"><h1 className="doc-title">Your session, together</h1>
        <p className="mt-3">{[invoice.service_label, formatLongDate(invoice.session_date), invoice.session_time, invoice.location].filter(Boolean).join(" · ")}</p>
        <p className="mt-3">Session total {formatCents(invoice.total_cents)} · Remaining {formatCents(journey.standing.outstandingCents)}</p>
        <ol className="my-6 grid gap-4 sm:grid-cols-3" aria-label="Booking progress">
          <li>1. Agreement<br /><strong>{journey.contractStatus === "completed" ? "Signed" : journey.contractStatus === "signature_received" ? "Awaiting studio signature" : journey.contractStatus === "awaiting_signature" ? "Review & sign" : journey.contractStatus ? "Contact studio" : "Being prepared"}</strong></li>
          <li>2. Initial payment<br /><strong>{journey.pending ? "Awaiting verification" : journey.standing.installments[0]?.remainingCents === 0 ? "Received" : "Zelle or Venmo"}</strong></li>
          <li>3. Session & delivery<br /><strong>{journey.session?.currentStatus === "delivered" ? "Gallery ready" : "Preparation & updates"}</strong></li>
        </ol>
        {journey.pending && <p role="status" className="mb-4">The studio is checking your reported payment. You do not need to send it again.</p>}
        <div className="flex flex-wrap gap-3">
          {journey.contractHref && <a className="gp-btn" href={journey.contractHref}>{journey.contractStatus === "awaiting_signature" ? "Review & sign" : journey.contractStatus === "completed" ? "View signed agreement" : "View agreement status"}</a>}
          <a className={journey.state.step === "payment" ? "gp-btn" : "gp-ghost"} href={invoiceLinkPath(invoice)}>{journey.state.step === "payment" ? `Continue to payment · ${formatCents(journey.standing.dueNowCents)}` : "View invoice & payments"}</a>
        </div>
        {journey.state.step === "ready" && <p className="mt-5" style={{ color: C.document.inkSoft }}>Your agreement and verified payment are saved here. Review your session details and preparation below.</p>}
      </section>
      {journey.session && <SessionCard session={journey.session} />}
      {preparation && <Questionnaire token={token} preparation={preparation} disabled={link.preview} />}
      <DocumentFooter business={settings.business_name} email={settings.contact_email} />
    </main>
  </div>;
}
