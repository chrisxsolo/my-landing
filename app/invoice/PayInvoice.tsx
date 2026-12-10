"use client";
// The top of the client's invoice when a payment is due: the amount, a Pay
// invoice button beside it, and the panel that button opens with the studio's
// payment details and the "I've sent my payment" report.
//
// Opening the panel, choosing a method, copying a detail and opening Venmo
// send nothing anywhere. Only "Notify studio" files a report, and a report is
// never a payment: the balance shown here changes only after the studio has
// verified the money.

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { G } from "@/lib/portalTheme";
import type { ClientPaymentMethod } from "@/lib/invoices/constants";
import { formatLongDate } from "@/lib/invoices/document";
import { formatCents } from "@/lib/invoices/money";
import type { PublicPaymentReport, PublicPaymentReports } from "@/lib/invoices/paymentReports";
import type { PaymentInstructions, PaymentMethodInstructions } from "@/lib/invoices/settings";
import { MethodDetails, MethodPicker } from "./PaymentInstructions";
import { ReportPayment } from "./ReportPayment";
import { PAY_MODE_NOTES, PRACTICE_PAY_INTRO, type PayMode } from "./reportPaymentState";

export interface PayInvoiceProps {
  token: string;
  next: { label: string; amountCents: number; dueDate: string | null };
  overdue: boolean;
  outstandingCents: number;
  invoiceNumber: number;
  businessName: string;
  instructions: PaymentInstructions;
  reports: PublicPaymentReports;
  mode: PayMode;
}

const money = { fontFamily: G.mono, fontVariantNumeric: "tabular-nums" } as const;
const STUDIO_TIME_ZONE = "America/Los_Angeles";
const REFRESH_GAP_MS = 20_000;
const METHOD_LABELS: Record<PublicPaymentReport["method"], string> = { zelle: "Zelle", venmo: "Venmo" };

/** The same words on the server and in any browser: the studio's calendar day, not the reader's. */
function reportedDay(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: STUDIO_TIME_ZONE, month: "long", day: "numeric", year: "numeric" }).format(new Date(iso));
}

const describeReport = (report: PublicPaymentReport) => `${formatCents(report.amountCents)} by ${METHOD_LABELS[report.method]}, reported ${reportedDay(report.reportedAt)}`;

/** What the client has reported and the studio has not yet verified. Shown without opening anything, and again after a reload. */
function ReportedPayments({ reports, outstandingCents, businessName }: { reports: PublicPaymentReports; outstandingCents: number; businessName: string }) {
  if (reports.pending.length) {
    return (
      <div className="mt-5 rounded-xl px-4 py-3" style={{ background: G.accentBg, border: `1px solid ${G.accentBorder}` }}>
        <p className="text-sm font-semibold" style={{ color: G.ink }}>Payment reported — awaiting verification</p>
        <ul className="mt-1 text-sm" style={{ color: G.ink }}>
          {reports.pending.map((report, index) => <li key={index} style={money}>{describeReport(report)}</li>)}
        </ul>
        <p className="mt-2 text-xs" style={{ color: G.inkSoft }}>
          Not verified yet: your invoice still shows {formatCents(outstandingCents)} owing until {businessName} confirms the money arrived.
        </p>
      </div>
    );
  }
  if (!reports.closed) return null;
  return (
    <p className="mt-5 rounded-xl px-4 py-3 text-sm" style={{ background: G.inset, border: `1px solid ${G.insetBorder}`, color: G.inkSoft }}>
      {businessName} closed your report of {describeReport(reports.closed)} without matching a payment. If you did send it, contact {businessName} or report it again.
    </p>
  );
}

/** Re-reads the invoice when the client comes back to this tab, for example from their banking app. */
function useRefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const onVisible = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < REFRESH_GAP_MS) return;
      last = Date.now();
      router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router]);
  return router;
}

/** The server's list, or the fresher one a report just returned, until the server's next answer arrives. */
function useReports(fromServer: PublicPaymentReports) {
  const [seen, setSeen] = useState(fromServer);
  const [local, setLocal] = useState<PublicPaymentReports | null>(null);
  if (fromServer !== seen) {
    setSeen(fromServer);
    setLocal(null);
  }
  return [local ?? fromServer, setLocal] as const;
}

interface PanelProps extends Pick<PayInvoiceProps, "token" | "next" | "outstandingCents" | "invoiceNumber" | "businessName" | "instructions" | "mode"> {
  id: string;
  method: PaymentMethodInstructions;
  reports: PublicPaymentReports;
  onSelect: (method: ClientPaymentMethod) => void;
  onReported: (reports: PublicPaymentReports) => void;
}

/** The studio's details for the chosen method, then the step that tells the studio the money was sent. */
function PayPanel({ id, method, reports, onSelect, onReported, token, next, outstandingCents, invoiceNumber, businessName, instructions, mode }: PanelProps) {
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => { headingRef.current?.focus(); }, []);
  const preview = mode === "draft_preview" || mode === "photographer_preview";
  return (
    <>
      <div className="sxs-perforation" aria-hidden />
      <section id={id} aria-labelledby={`${id}-heading`} className="p-6 sm:p-8">
        <h2 id={`${id}-heading`} ref={headingRef} tabIndex={-1} className="text-base font-semibold outline-none" style={{ color: G.ink }}>How to pay</h2>
        <p className="mb-4 mt-1 text-sm" style={{ color: G.inkSoft }}>
          {mode === "practice" ? PRACTICE_PAY_INTRO : <>First send the payment in your own app. Then come back and tell {businessName}, under &ldquo;After you pay&rdquo; below.</>}
        </p>
        {preview && <p className="mb-4 rounded-lg px-3 py-2 text-xs font-semibold" style={{ background: G.inset, border: `1px solid ${G.insetBorder}`, color: G.inkSoft }}>{PAY_MODE_NOTES[mode]}</p>}
        {instructions.methods.length > 1 && <MethodPicker methods={instructions.methods} selected={method.method} onSelect={onSelect} legend="Payment method" />}
        <MethodDetails method={method} amountCents={next.amountCents} invoiceNumber={invoiceNumber} linksEnabled={!preview && mode !== "practice"} />
        <div className="mt-5 space-y-2 text-sm" style={{ color: G.inkSoft }}>
          {instructions.reference && <p>{instructions.reference}</p>}
          {instructions.note && <p>{instructions.note}</p>}
          <p>You pay in your own {instructions.methods.map((entry) => entry.label).join(" or ")} app. This page does not take payments, and opening the app does not tell the studio you paid.</p>
        </div>
        <ReportPayment token={token} methods={instructions.methods} selectedMethod={method.method} dueNowCents={next.amountCents}
          outstandingCents={outstandingCents} businessName={businessName} mode={mode} reports={reports} onReported={onReported} />
      </section>
    </>
  );
}

export function PayInvoice(props: PayInvoiceProps) {
  const { next, overdue, outstandingCents, businessName, instructions } = props;
  const router = useRefreshOnReturn();
  const [reports, setReports] = useReports(props.reports);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(instructions.methods[0]?.method ?? null);
  const panelId = useId();

  const method = instructions.methods.find((entry) => entry.method === selected) ?? instructions.methods[0];
  const due = next.dueDate ? `${overdue ? "Was due" : "Due by"} ${formatLongDate(next.dueDate)}` : "Due on receipt";
  return (
    <>
      <section aria-label="Amount due" className="p-6 sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="gp-mono">Due now · {next.label}</p>
            <p className="gp-display mt-1 text-4xl sm:text-6xl" style={money}>{formatCents(next.amountCents)}</p>
            <p className="mt-2 text-sm" style={{ color: overdue ? G.red : G.inkSoft }}>{due}</p>
          </div>
          {method && (
            <button type="button" className="gp-btn w-full sm:w-auto" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen((current) => !current)}>
              Pay invoice · {formatCents(next.amountCents)}
            </button>
          )}
        </div>
        {!method && <p className="mt-4 text-sm" style={{ color: G.inkSoft }}>Payment details are on their way. {businessName} will send them to you directly; contact the studio if you need them now.</p>}
        <ReportedPayments reports={reports} outstandingCents={outstandingCents} businessName={businessName} />
      </section>
      {method && open && (
        <PayPanel {...props} id={panelId} method={method} reports={reports} onSelect={setSelected}
          onReported={(fresh) => { setReports(fresh); router.refresh(); }} />
      )}
    </>
  );
}
