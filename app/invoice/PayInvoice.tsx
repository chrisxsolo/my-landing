"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { C } from "@/lib/colors";
import { CheckoutFrame } from "@/app/components/client-documents/CheckoutFrame";
import { formatLongDate, type InvoiceDocumentPayment } from "@/lib/invoices/document";
import { formatCents } from "@/lib/invoices/money";
import type { ClientPaymentMethod } from "@/lib/invoices/constants";
import type { PublicPaymentReport, PublicPaymentReports } from "@/lib/invoices/paymentReports";
import type { PaymentInstructions } from "@/lib/invoices/settings";
import { MethodDetails, MethodPicker } from "./PaymentInstructions";
import { ReportPayment } from "./ReportPayment";
import { PAY_MODE_NOTES, PRACTICE_PAY_INTRO, type PayMode } from "./reportPaymentState";

const G = C.document;
const money = { fontVariantNumeric: "tabular-nums" } as const;
export interface PayInvoiceProps {
  token: string;
  next: { label: string; amountCents: number; dueDate: string | null };
  payments: InvoiceDocumentPayment[];
  overdue: boolean;
  outstandingCents: number;
  invoiceNumber: number;
  businessName: string;
  instructions: PaymentInstructions;
  reports: PublicPaymentReports;
  mode: PayMode;
}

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

interface MethodStepProps extends PayInvoiceProps {
  amountCents: number;
  selected: ClientPaymentMethod | null;
  onSelect: (method: ClientPaymentMethod) => void;
  onReported: (reports: PublicPaymentReports) => void;
}

function MethodStep({ amountCents, selected, onSelect, onReported, ...props }: MethodStepProps) {
  const { instructions, mode, businessName } = props;
  const method = instructions.methods.find((entry) => entry.method === selected);
  const preview = mode === "draft_preview" || mode === "photographer_preview";
  return <>
    <div className="doc-card text-xl font-medium">Payment amount: {formatCents(amountCents)}</div>
    <section className="doc-card">
      {preview && <p className="mb-5 text-sm">{PAY_MODE_NOTES[mode]}</p>}
      {mode === "practice" && <p className="mb-5 text-sm">{PRACTICE_PAY_INTRO}</p>}
      <MethodPicker methods={instructions.methods} selected={selected} onSelect={onSelect} legend="Payment method" />
      {method && <>
        <h3 className="text-lg font-medium mt-8">Payment instructions</h3>
        <div className="doc-instructions"><MethodDetails method={method} amountCents={amountCents} invoiceNumber={props.invoiceNumber} linksEnabled={!preview && mode !== "practice"} /></div>
        <div className="mt-5 space-y-2 text-sm" style={{ color: G.inkSoft }}>
          {instructions.reference && <p>{instructions.reference}</p>}{instructions.note && <p>{instructions.note}</p>}
          <p>Send your payment in your own {method.label} app, then notify {businessName} below. Your invoice updates after the studio verifies the payment.</p>
        </div>
        <ReportPayment token={props.token} methods={instructions.methods} selectedMethod={method.method} dueNowCents={amountCents}
          outstandingCents={props.outstandingCents} businessName={businessName} mode={mode} reports={props.reports} onReported={onReported} />
      </>}
    </section>
  </>;
}

function AmountStep({ payments, selectedCount, onSelect, amountCents, onContinue }: {
  payments: PayInvoiceProps["next"][]; selectedCount: number; onSelect: (count: number) => void; amountCents: number; onContinue: () => void;
}) {
  return <>
    <p className="doc-checkout-intro">{payments.length > 1 ? `Your remaining balance is split into ${payments.length} payments. Select a later payment to include the earlier payments too.` : "Review your payment amount below."}</p>
    <fieldset><legend className="sr-only">Choose payments</legend><div className="doc-payment-options">
      {payments.map((payment, index) => <label className="doc-payment-choice" key={index}>
        <input type="checkbox" aria-label={`Payment ${index + 1}: ${payment.label}`} checked={index < selectedCount} onChange={() => onSelect(index < selectedCount ? Math.max(1, index) : index + 1)} />
        <span>Payment {index + 1}</span><strong>{formatCents(payment.amountCents)}</strong>
        <small>{payment.dueDate ? `Due ${formatLongDate(payment.dueDate)}` : "Due on receipt"}</small>
      </label>)}
    </div></fieldset>
    <button className="gp-btn w-full sm:max-w-sm" onClick={onContinue}>Pay {formatCents(amountCents)}</button>
  </>;
}

function PaymentCheckout({ props, onClose, onReported, active }: { active: boolean; props: PayInvoiceProps; onClose: () => void; onReported: (reports: PublicPaymentReports) => void }) {
  const [step, setStep] = useState<"amount" | "method">("amount");
  const [selectedCount, setSelectedCount] = useState(1);
  const [selected, setSelected] = useState<ClientPaymentMethod | null>(null);
  const remaining = props.payments.filter((payment) => payment.remainingCents > 0).map((payment) => ({ ...payment, amountCents: payment.remainingCents }));
  const payments = remaining.length ? remaining : [props.next];
  const amountCents = Math.min(props.outstandingCents, payments.slice(0, selectedCount).reduce((sum, payment) => sum + payment.amountCents, 0));
  return <CheckoutFrame active={active} title={step === "amount" ? "Choose your payment amount" : "How would you like to pay?"} invoiceNumber={props.invoiceNumber} onBack={step === "amount" ? onClose : () => setStep("amount")}>
    <div hidden={step !== "amount"}><AmountStep payments={payments} selectedCount={selectedCount} onSelect={setSelectedCount} amountCents={amountCents} onContinue={() => setStep("method")} /></div>
    <div hidden={step !== "method"}><MethodStep {...props} amountCents={amountCents} selected={selected} onSelect={setSelected} onReported={onReported} /></div>
  </CheckoutFrame>;
}

export function PayInvoice(props: PayInvoiceProps) {
  const router = useRefreshOnReturn();
  const [reports, setReports] = useReports(props.reports);
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const { next, outstandingCents, businessName, instructions } = props;
  return <section aria-label="Amount due" className="sxs-no-print">
    <p className="sr-only">Due now · {next.label}. {formatCents(next.amountCents)}. {next.dueDate ? `Due by ${formatLongDate(next.dueDate)}` : "Due on receipt"}</p>
    {instructions.methods.length ? <button className="gp-btn w-full" aria-label={`Pay invoice · ${formatCents(next.amountCents)}`} aria-expanded={open} onClick={() => { setHasOpened(true); setOpen(true); }}>Pay now</button>
      : <p>Payment details are on their way. {businessName} will send them to you directly; contact the studio if you need them now.</p>}
    <ReportedPayments reports={reports} outstandingCents={outstandingCents} businessName={businessName} />
    {hasOpened && <PaymentCheckout active={open} props={{ ...props, reports }} onClose={() => setOpen(false)} onReported={(fresh) => { setReports(fresh); router.refresh(); }} />}
  </section>;
}
