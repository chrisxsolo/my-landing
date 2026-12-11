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
  verificationUnavailable?: boolean;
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
        <p className="mt-2 text-sm font-medium">Do not send this payment again while it is being verified.</p>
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
  const pending = props.reports.pending.length > 0;
  return <>
    {!pending && <div className="doc-card text-xl font-medium">Payment amount: {formatCents(amountCents)}</div>}
    <section className="doc-card">
      {preview && <p className="mb-5 text-sm">{PAY_MODE_NOTES[mode]}</p>}
      {mode === "practice" && <p className="mb-5 text-sm">{PRACTICE_PAY_INTRO}</p>}
      {pending ? <p className="mb-5">Your payment is awaiting verification. You can review its status below, or report a separate transfer you have already made.</p>
        : <><p className="mb-5 text-sm">Payment happens outside this website. Send the amount through Zelle in your bank app or through Venmo, then return here to report it. Opening an app does not make or confirm a payment.</p>
          <MethodPicker methods={instructions.methods} selected={selected} onSelect={onSelect} legend="Payment method" /></>}
      {method && <>
        {!pending && <><h3 className="text-lg font-medium mt-8">Payment instructions</h3>
        <div className="doc-instructions"><MethodDetails method={method} amountCents={amountCents} invoiceNumber={props.invoiceNumber} linksEnabled={!preview && mode !== "practice"} /></div>
        <div className="mt-5 space-y-2 text-sm" style={{ color: G.inkSoft }}>
          {instructions.reference && <p>{instructions.reference}</p>}{instructions.note && <p>{instructions.note}</p>}
          <p>Send your payment in your own {method.label} app, then notify {businessName} below. Your invoice updates after the studio verifies the payment.</p>
        </div></>}
        <ReportPayment token={props.token} methods={instructions.methods} selectedMethod={method.method} dueNowCents={amountCents}
          outstandingCents={props.outstandingCents} businessName={businessName} mode={mode} reports={props.reports} onReported={onReported} />
      </>}
    </section>
  </>;
}

function AmountStep({ payments, selectedCount, onSelect, amountCents, outstandingCents, onFullBalance, onContinue }: {
  payments: PayInvoiceProps["next"][]; selectedCount: number; onSelect: (count: number) => void; amountCents: number; outstandingCents: number; onFullBalance: () => void; onContinue: () => void;
}) {
  return <>
    <p className="doc-checkout-intro">{payments.length > 1 ? `Your remaining balance is split into ${payments.length} payments. Select a later payment to include the earlier payments too.` : "Review your payment amount below."}</p>
    <fieldset><legend className="sr-only">Choose payments</legend><div className="doc-payment-options">
      {payments.map((payment, index) => <label className="doc-payment-choice" key={index}>
        <input type="checkbox" aria-label={`Payment ${index + 1}: ${payment.label}`} checked={index < selectedCount} onChange={() => onSelect(index < selectedCount ? Math.max(1, index) : index + 1)} />
        <span>{payment.label}</span><strong>{formatCents(payment.amountCents)}</strong>
        <small>{payment.dueDate ? `Due ${formatLongDate(payment.dueDate)}` : "Due on receipt"}</small>
      </label>)}
    </div></fieldset>
    <button className="gp-btn w-full sm:max-w-sm" onClick={onContinue}>Pay {formatCents(amountCents)}</button>
    {outstandingCents > payments[0].amountCents && <button type="button" className="gp-ghost w-full sm:max-w-sm mt-3" onClick={onFullBalance}>Pay full balance · {formatCents(outstandingCents)}</button>}
  </>;
}

function PaymentCheckout({ props, onClose, onReported, active }: { active: boolean; props: PayInvoiceProps; onClose: () => void; onReported: (reports: PublicPaymentReports) => void }) {
  const [step, setStep] = useState<"amount" | "method">("amount");
  const [selectedCount, setSelectedCount] = useState(1);
  const [fullBalance, setFullBalance] = useState(false);
  const pending = props.reports.pending.length > 0;
  const [selected, setSelected] = useState<ClientPaymentMethod | null>(pending ? props.instructions.methods[0]?.method ?? null : null);
  const remaining = props.payments.filter((payment) => payment.remainingCents > 0).map((payment) => ({ ...payment, amountCents: payment.remainingCents }));
  const payments = remaining.length ? remaining : [props.next];
  const amountCents = fullBalance ? props.outstandingCents : Math.min(props.outstandingCents, payments.slice(0, selectedCount).reduce((sum, payment) => sum + payment.amountCents, 0));
  return <CheckoutFrame active={active} title={pending ? "Review your reported payment" : step === "amount" ? "Choose your payment amount" : "How would you like to pay?"} invoiceNumber={props.invoiceNumber} onBack={pending || step === "amount" ? onClose : () => { setFullBalance(false); setStep("amount"); }}>
    <div hidden={pending || step !== "amount"}><AmountStep payments={payments} selectedCount={selectedCount} onSelect={(count) => { setSelectedCount(count); setFullBalance(false); }} amountCents={amountCents} outstandingCents={props.outstandingCents} onFullBalance={() => { setFullBalance(true); setStep("method"); }} onContinue={() => setStep("method")} /></div>
    <div hidden={!pending && step !== "method"}><MethodStep {...props} amountCents={amountCents} selected={selected ?? (pending ? props.instructions.methods[0]?.method ?? null : null)} onSelect={setSelected} onReported={onReported} /></div>
  </CheckoutFrame>;
}

export function PayInvoice(props: PayInvoiceProps) {
  const router = useRefreshOnReturn();
  const [reports, setReports] = useReports(props.reports);
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const { next, outstandingCents, businessName, instructions, verificationUnavailable } = props;
  const pending = reports.pending.length > 0;
  return <section aria-label="Amount due" className="sxs-no-print">
    <div className="doc-payment-summary">
      <div>
        <p className="doc-label">{pending || verificationUnavailable ? "Scheduled payment · " : "Due now · "}{next.label}</p>
        <p className="doc-due-amount" style={money}>{formatCents(next.amountCents)}</p>
        <p className="mt-1">{next.dueDate ? `${props.overdue ? "Overdue since" : "Due by"} ${formatLongDate(next.dueDate)}` : "Due on receipt"}</p>
      </div>
      <dl className="doc-balance"><div className="flex justify-between gap-3"><dt>Outstanding balance{pending ? " · awaiting verification" : ""}</dt><dd style={money}>{formatCents(outstandingCents)}</dd></div>
        {!pending && !verificationUnavailable && <div className="flex justify-between gap-3 mt-1"><dt>Balance after this payment</dt><dd style={money}>{formatCents(Math.max(0, outstandingCents - next.amountCents))}</dd></div>}</dl>
    </div>
    {verificationUnavailable ? <div role="alert">
      <p>We could not check your payment reports. Please wait before sending a payment so you do not pay twice. Retry below or contact {businessName} for help.</p>
      <button type="button" className="gp-ghost mt-3" onClick={() => router.refresh()}>Retry payment status</button>
    </div> : instructions.methods.length ? <div className="doc-payment-action"><button className="gp-btn w-full" aria-expanded={open} onClick={() => { setHasOpened(true); setOpen(true); }}>{pending ? "Review reported payment" : `Pay ${next.label} · ${formatCents(next.amountCents)}`}</button></div>
      : <p>Payment details are on their way. {businessName} will send them to you directly; contact the studio if you need them now.</p>}
    <ReportedPayments reports={reports} outstandingCents={outstandingCents} businessName={businessName} />
    {hasOpened && <PaymentCheckout active={open && !verificationUnavailable} props={{ ...props, reports }} onClose={() => setOpen(false)} onReported={(fresh) => { setReports(fresh); router.refresh(); }} />}
  </section>;
}
