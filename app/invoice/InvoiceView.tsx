import { C } from "@/lib/colors";
import { DocumentStyles } from "@/app/components/client-documents/DocumentStyles";
import { DocumentFacts, DocumentFooter, DocumentHero, DocumentTools } from "@/app/components/client-documents/DocumentShell";
import { formatLongDate, NOTHING_DUE_LABEL, type InvoiceDocument } from "@/lib/invoices/document";
import { formatCents } from "@/lib/invoices/money";
import type { PublicPaymentReports } from "@/lib/invoices/paymentReports";
import { PracticeBanner } from "./PracticeBanner";
import { InvoiceItems, InvoiceSchedule } from "./InvoiceDetails";
import { PayInvoice } from "./PayInvoice";
import type { PayMode } from "./reportPaymentState";

function Greeting({ doc }: { doc: InvoiceDocument }) {
  if (doc.next && doc.settlement === "payment_due") return <>Your next payment of {formatCents(doc.next.amountCents)} is due{doc.next.dueDate ? <> on {formatLongDate(doc.next.dueDate)}.</> : " on receipt."}</>;
  if (doc.settlement === "settled") return <>Thank you for your payment.</>;
  if (doc.settlement === "void") return <>This invoice has been cancelled.</>;
  return <>Here are your invoice details.</>;
}

function Standing({ doc }: { doc: InvoiceDocument }) {
  if (doc.settlement === "void") return <p>This invoice was cancelled and nothing is owed on it. If you were expecting something else, reply to {doc.business.name}.</p>;
  if (doc.settlement === "nothing_due") return <p>{NOTHING_DUE_LABEL}. Nothing is owed on this invoice.</p>;
  if (doc.settlement === "schedule_missing") return <div>
    <p className="doc-label">Balance · {doc.preview ? "payment schedule not set" : "payment details pending"}</p>
    <p className="text-3xl mt-2">{formatCents(doc.outstandingCents)}</p>
    <p className="mt-3">{doc.preview ? "This draft has no payment schedule yet. Set the schedule and issue the invoice to enable payments." : `The payment schedule for this invoice is being updated. Please contact ${doc.business.name} before you send a payment.`}</p>
    {doc.preview && <button className="gp-btn mt-5" disabled>Pay invoice (preview only)</button>}
  </div>;
  return <div><p className="text-xl">Paid in full</p><p className="mt-2">{formatCents(doc.paidCents)} received. Thank you, {doc.client.firstName || "and see you soon"}.</p></div>;
}

interface Props {
  doc: InvoiceDocument;
  pdfHref: string;
  previewNote: string | null;
  token: string;
  reports: PublicPaymentReports;
  verificationUnavailable?: boolean;
  payMode: PayMode;
  journey?: React.ReactNode;
}

function InvoiceSummary({ doc, pdfHref, token, reports, payMode, verificationUnavailable }: Props) {
  return <section className="doc-card" aria-label="Invoice details">
    <div className="doc-summary-head"><h1 className="doc-title">Invoice #{doc.number}</h1>
      <span className="doc-status" data-tone={doc.status === "paid" ? "success" : doc.status === "overdue" ? "danger" : doc.status === "void" ? "quiet" : undefined}>{doc.statusLabel}</span>
      <DocumentTools pdfHref={pdfHref} />
    </div>
    <DocumentFacts business={doc.business.name} client={doc.client.name} date={formatLongDate(doc.issueDate)} />
    {doc.settlement === "payment_due" && doc.next
      ? <PayInvoice token={token} next={doc.next} payments={doc.payments} overdue={doc.status === "overdue"} outstandingCents={doc.outstandingCents} invoiceNumber={doc.number}
          businessName={doc.business.name} instructions={doc.instructions} reports={reports} mode={payMode} verificationUnavailable={verificationUnavailable} />
      : <Standing doc={doc} />}
  </section>;
}

export function InvoiceView(props: Props) {
  const { doc, previewNote } = props;
  return <div className="doc-root">
    <DocumentStyles />
    {doc.practice && <PracticeBanner />}
    {previewNote && <p role="status" className="sxs-no-print px-4 py-2 text-center text-xs" style={{ background: C.document.dark, color: C.white }}>{previewNote}</p>}
    <DocumentHero business={doc.business.name} name={doc.client.firstName} image={doc.business.bannerImageUrl}><Greeting doc={doc} /></DocumentHero>
    <main className="doc-content">
      <InvoiceSummary {...props} />
      {props.journey}
      <InvoiceItems doc={doc} />
      <InvoiceSchedule payments={doc.payments} />
      <DocumentFooter business={doc.business.name} email={doc.business.contactEmail} />
    </main>
  </div>;
}

export function InvoiceLinkExpired({ recovery }: { recovery?: React.ReactNode } = {}) {
  return <div className="doc-root"><DocumentStyles /><main className="mx-auto max-w-md px-6 py-24 text-center">
    <p className="doc-label">SoloXSnaps</p><h1 className="text-3xl mt-4">This link has expired</h1>
    <p className="mt-4">For your privacy, invoice links stop working after a while. Reply to the email it came in and a fresh link will be sent to you.</p>
    {recovery}
  </main></div>;
}
