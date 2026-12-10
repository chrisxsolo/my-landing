// The invoice as the client sees it: a gallery-print slip in the client
// portal's own paper-and-ink theme. Rendered on the server from the
// InvoiceDocument, the same object the PDF and the email are built from.

import PortalStyleTag from "@/app/components/portal-style-tag";
import { G } from "@/lib/portalTheme";
import { PracticeBanner } from "./PracticeBanner";
import type { ClientInvoiceStatus } from "@/lib/invoices/constants";
import { formatLongDate, NOTHING_DUE_LABEL, type InvoiceDocument, type InvoiceDocumentPayment } from "@/lib/invoices/document";
import { formatCents } from "@/lib/invoices/money";
import type { PublicPaymentReports } from "@/lib/invoices/paymentReports";
import { PayInvoice } from "./PayInvoice";
import type { PayMode } from "./reportPaymentState";

type Tone = { color: string; bg: string; border: string };
const AMBER: Tone = { color: G.accent, bg: G.accentBg, border: G.accentBorder };
const GREEN: Tone = { color: G.green, bg: G.greenBg, border: G.greenBorder };
const RED: Tone = { color: G.red, bg: G.redBg, border: G.redBorder };
const QUIET: Tone = { color: G.inkSoft, bg: G.inset, border: G.insetBorder };
const STATUS_TONES: Record<ClientInvoiceStatus, Tone> = { unpaid: AMBER, partially_paid: AMBER, paid: GREEN, overdue: RED, void: QUIET };
const PAYMENT_TONES: Record<InvoiceDocumentPayment["status"], Tone> = { paid: GREEN, partially_paid: AMBER, unpaid: QUIET, overdue: RED };

const money = { fontFamily: G.mono, fontVariantNumeric: "tabular-nums" } as const;

function Chip({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-md px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em]"
      style={{ color: tone.color, background: tone.bg, border: `1px solid ${tone.border}`, fontFamily: G.mono }}>
      {children}
    </span>
  );
}

function Masthead({ doc }: { doc: InvoiceDocument }) {
  return (
    <header className="sxs-rise">
      {doc.business.bannerImageUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- the studio's own banner, hosted anywhere
        <img src={doc.business.bannerImageUrl} alt="" referrerPolicy="no-referrer" className="mb-6 h-36 w-full rounded-2xl object-cover sm:h-48" />
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="gp-mono" style={{ color: G.accent }}>{doc.business.name}</p>
          <h1 className="gp-display mt-2 text-4xl sm:text-5xl">Invoice <span style={{ color: G.inkFaint }}>#</span>{doc.number}</h1>
        </div>
        <Chip tone={STATUS_TONES[doc.status]}>{doc.statusLabel}</Chip>
      </div>
    </header>
  );
}

/** A balance that cannot be paid from this page yet, shown as it truly is, with the reason. */
function BalanceWithoutSchedule({ doc }: { doc: InvoiceDocument }) {
  const reason = doc.preview
    ? "This draft has no payment schedule yet, so there is no amount to ask for. Set the schedule and issue the invoice, and the client sees a Pay invoice button here."
    : `The payment schedule for this invoice is being updated. Please contact ${doc.business.name} before you send a payment.`;
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="gp-mono">Balance · {doc.preview ? "payment schedule not set" : "payment details pending"}</p>
        <p className="gp-display mt-1 text-4xl sm:text-6xl" style={money}>{formatCents(doc.outstandingCents)}</p>
        <p className="mt-2 max-w-md text-sm" style={{ color: G.inkSoft }}>{reason}</p>
      </div>
      {doc.preview && <button type="button" className="gp-btn w-full sm:w-auto" disabled>Pay invoice (preview only)</button>}
    </div>
  );
}

/**
 * The stub at the top of the slip when there is nothing to pay from here. One
 * answer per settlement, so the words can never disagree with the balance:
 * "Paid in full" is said only when the invoice is settled.
 */
function Standing({ doc }: { doc: InvoiceDocument }) {
  if (doc.settlement === "void") {
    return <p className="text-sm" style={{ color: G.inkSoft }}>This invoice was cancelled and nothing is owed on it. If you were expecting something else, reply to {doc.business.name}.</p>;
  }
  if (doc.settlement === "schedule_missing") return <BalanceWithoutSchedule doc={doc} />;
  if (doc.settlement === "nothing_due") {
    return (
      <div>
        <p className="gp-mono">{NOTHING_DUE_LABEL}</p>
        <p className="mt-2 text-sm" style={{ color: G.inkSoft }}>Nothing is owed on this invoice.</p>
      </div>
    );
  }
  return (
    <div>
      <p className="gp-mono" style={{ color: G.green }}>Paid in full</p>
      <p className="gp-display mt-2 text-3xl">Thank you, {doc.client.firstName || "and see you soon"}.</p>
      <p className="mt-2 text-sm" style={{ color: G.inkSoft }}>{formatCents(doc.paidCents)} received. Nothing more is owed on this invoice.</p>
    </div>
  );
}

function Facts({ doc }: { doc: InvoiceDocument }) {
  const session = [doc.session.service, [formatLongDate(doc.session.date), doc.session.time].filter(Boolean).join(" at "), doc.session.location].filter(Boolean);
  const facts: [string, string[]][] = [
    ["Billed to", [doc.client.name]],
    ["Session", session.length ? session : ["To be confirmed"]],
    ["Issued", [formatLongDate(doc.issueDate)]],
  ];
  return (
    <dl className="grid gap-5 sm:grid-cols-3">
      {facts.map(([label, lines]) => (
        <div key={label}>
          <dt className="gp-mono">{label}</dt>
          <dd className="mt-1.5 text-sm leading-relaxed" style={{ color: G.ink }}>{lines.map((line) => <span key={line} className="block">{line}</span>)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Lines({ doc }: { doc: InvoiceDocument }) {
  return (
    <ul>
      {doc.lines.map((line, index) => (
        <li key={index} className="flex items-start justify-between gap-4 py-4" style={{ borderTop: `1px solid ${G.border}` }}>
          <div className="min-w-0">
            <p className="font-semibold" style={{ color: G.ink }}>{line.name}</p>
            {line.description && <p className="mt-1 whitespace-pre-line text-sm leading-relaxed" style={{ color: G.inkSoft }}>{line.description}</p>}
            {line.quantity > 1 && <p className="mt-1 text-xs" style={{ ...money, color: G.inkFaint }}>{line.quantity} × {formatCents(line.unitCents)}</p>}
          </div>
          <p className="shrink-0 text-sm" style={{ ...money, color: line.discount ? G.green : G.ink }}>{line.discount ? "−" : ""}{formatCents(line.amountCents)}</p>
        </li>
      ))}
    </ul>
  );
}

function Totals({ doc }: { doc: InvoiceDocument }) {
  const rows: [string, string, boolean][] = [
    ["Subtotal", formatCents(doc.subtotalCents), false],
    ...(doc.discountCents ? [["Discount", `−${formatCents(doc.discountCents)}`, false] as [string, string, boolean]] : []),
    ...(doc.taxCents ? [["Tax", formatCents(doc.taxCents), false] as [string, string, boolean]] : []),
    ["Total", formatCents(doc.totalCents), true],
    ...(doc.paidCents ? [["Paid", `−${formatCents(doc.paidCents)}`, false] as [string, string, boolean]] : []),
    // A cancelled invoice owes nothing, so it shows no balance to contradict that.
    ...(doc.settlement === "void" ? [] : [["Balance", formatCents(doc.outstandingCents), true] as [string, string, boolean]]),
  ];
  return (
    <dl className="ml-auto w-full max-w-xs space-y-1.5 pt-4" style={{ borderTop: `1px solid ${G.borderStrong}` }}>
      {rows.map(([label, value, strong]) => (
        <div key={label} className="flex justify-between text-sm" style={{ color: strong ? G.ink : G.inkSoft }}>
          <dt className={strong ? "font-semibold" : ""}>{label}</dt>
          <dd className={strong ? "text-base font-semibold" : ""} style={money}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Schedule({ payments }: { payments: InvoiceDocumentPayment[] }) {
  if (!payments.length) return null;
  return (
    <section aria-labelledby="schedule-heading" className="mt-10">
      <h2 id="schedule-heading" className="gp-mono mb-1">Payment schedule</h2>
      <ol>
        {payments.map((payment, index) => (
          <li key={index} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3" style={{ borderTop: `1px solid ${G.border}` }}>
            <div>
              <p className="text-sm font-semibold" style={{ color: G.ink }}>{payment.label}</p>
              <p className="text-xs" style={{ color: G.inkSoft }}>
                {payment.status === "paid" && payment.receivedOn ? `Received ${formatLongDate(payment.receivedOn)}` : payment.dueDate ? `Due ${formatLongDate(payment.dueDate)}` : "Due on receipt"}
                {payment.status !== "paid" && payment.remainingCents !== payment.amountCents ? ` · ${formatCents(payment.remainingCents)} left` : ""}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-sm" style={money}>{formatCents(payment.amountCents)}</span>
              <Chip tone={PAYMENT_TONES[payment.status]}>{payment.statusLabel}</Chip>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

const PAGE_STYLES = `
  .sxs-slip { position: relative; }
  .sxs-perforation { border-top: 2px dashed ${G.borderStrong}; position: relative; }
  .sxs-perforation::before, .sxs-perforation::after {
    content: ""; position: absolute; top: -11px; width: 20px; height: 20px; border-radius: 999px; background: ${G.page};
    box-shadow: inset 0 0 0 1px ${G.border};
  }
  .sxs-perforation::before { left: -11px; }
  .sxs-perforation::after { right: -11px; }
  @media (prefers-reduced-motion: no-preference) {
    .sxs-rise { animation: sxs-rise 520ms cubic-bezier(0.2, 0.7, 0.2, 1) both; }
    .sxs-rise-2 { animation-delay: 90ms; }
    @keyframes sxs-rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
  }
`;

interface Props {
  doc: InvoiceDocument;
  pdfHref: string;
  /** Shown only to the signed-in photographer. */
  previewNote: string | null;
  /** The link's own token, for the one request that files a payment report. */
  token: string;
  reports: PublicPaymentReports;
  payMode: PayMode;
}

export function InvoiceView({ doc, pdfHref, previewNote, token, reports, payMode }: Props) {
  return (
    <div className="gp-root">
      <PortalStyleTag />
      <style>{PAGE_STYLES}</style>
      {doc.practice && <PracticeBanner />}
      {previewNote && <p role="status" className="px-4 py-2 text-center text-xs font-semibold" style={{ background: G.dark, color: G.paperText }}>{previewNote}</p>}
      <main className="mx-auto max-w-2xl px-4 py-10 sm:py-14">
        <Masthead doc={doc} />
        <article className="gp-panel sxs-slip sxs-rise sxs-rise-2 mt-8 overflow-hidden">
          {doc.settlement === "payment_due" && doc.next
            ? <PayInvoice token={token} next={doc.next} overdue={doc.status === "overdue"} outstandingCents={doc.outstandingCents} invoiceNumber={doc.number}
                businessName={doc.business.name} instructions={doc.instructions} reports={reports} mode={payMode} />
            : <section aria-label="Amount due" className="p-6 sm:p-8"><Standing doc={doc} /></section>}
          <div className="sxs-perforation" aria-hidden />
          <section aria-label="Invoice details" className="p-6 sm:p-8">
            <Facts doc={doc} />
            <div className="mt-8"><Lines doc={doc} /><Totals doc={doc} /></div>
            <Schedule payments={doc.payments} />
            {doc.notes.trim() && (
              <section aria-labelledby="notes-heading" className="mt-10">
                <h2 id="notes-heading" className="gp-mono mb-2">A note from {doc.business.name}</h2>
                <p className="whitespace-pre-line text-sm leading-relaxed" style={{ color: G.inkSoft }}>{doc.notes}</p>
              </section>
            )}
          </section>
        </article>
        <footer className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm" style={{ color: G.inkSoft }}>
          <a href={pdfHref} className="rounded-full px-4 py-2 font-semibold" style={{ border: `1px solid ${G.borderStrong}`, color: G.ink, background: G.panel }}>Download PDF</a>
          <p>
            Questions?{" "}
            {doc.business.contactEmail ? <a href={`mailto:${doc.business.contactEmail}`} className="underline" style={{ color: G.ink }}>{doc.business.contactEmail}</a> : `Reply to ${doc.business.name}.`}
          </p>
        </footer>
      </main>
    </div>
  );
}

export function InvoiceLinkExpired() {
  return (
    <div className="gp-root">
      <PortalStyleTag />
      <main className="mx-auto max-w-md px-4 py-24 text-center">
        <p className="gp-mono" style={{ color: G.accent }}>SoloXSnaps</p>
        <h1 className="gp-display mt-3 text-3xl">This link has expired</h1>
        <p className="mt-3 text-sm leading-relaxed" style={{ color: G.inkSoft }}>For your privacy, invoice links stop working after a while. Reply to the email it came in and a fresh link will be sent to you.</p>
      </main>
    </div>
  );
}
