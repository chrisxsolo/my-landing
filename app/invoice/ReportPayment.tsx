"use client";
// "I've sent my payment": the client tells the studio they paid. It files a
// report and nothing more. The invoice does not change until the studio has
// checked the money and recorded it, and the copy here says so every time.
//
// One idempotency key is kept from the first attempt until an attempt
// succeeds, so a dropped connection or a double tap can never file two
// reports for one payment.

import { useEffect, useId, useRef, useState } from "react";
import { C } from "@/lib/colors";
import type { ClientPaymentMethod } from "@/lib/invoices/constants";
import { formatCents, parseMoneyToCents } from "@/lib/invoices/money";
import type { PublicPaymentReports } from "@/lib/invoices/paymentReports";
import type { PaymentMethodInstructions } from "@/lib/invoices/settings";
import { MethodPicker } from "./PaymentInstructions";
import {
  centsToAmountText, PAY_MODE_NOTES, PRACTICE_PAY_AFTER, reportAmountProblem, reportTextProblem, sendPaymentReport, type PayMode, type ReportRequest, type ReportResult,
} from "./reportPaymentState";

const G = C.document;

type Failure = Extract<ReportResult, { ok: false }>;
type Step = "idle" | "review" | "sent";
interface Form { method: ClientPaymentMethod; amount: string; payerName: string; reference: string }
interface Sent { method: string; amountCents: number }

export interface ReportPaymentProps {
  token: string;
  methods: readonly PaymentMethodInstructions[];
  /** The method chosen in the instructions above; the form starts on it. */
  selectedMethod: ClientPaymentMethod;
  dueNowCents: number;
  outstandingCents: number;
  businessName: string;
  mode: PayMode;
  reports: PublicPaymentReports;
  onReported: (reports: PublicPaymentReports) => void;
}

const LABEL = "mb-1.5 block text-xs font-semibold";
/** The portal's quiet button, at a size a thumb can hit, and free to wrap on a narrow phone. */
const GHOST = "gp-ghost !min-h-[44px] !h-auto !whitespace-normal py-2 text-left";
const CONFIRM_COPY = "Only submit after you have sent the payment. This notifies the studio; your invoice updates after the payment is verified.";

function Field({ label, optional, error, children }: { label: string; optional?: boolean; error?: string | null; children: (id: string, describedBy: string | undefined) => React.ReactNode }) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id} className={LABEL} style={{ color: G.inkSoft }}>{label}{optional ? " (optional)" : ""}</label>
      {children(id, error ? errorId : undefined)}
      {error && <p id={errorId} role="alert" className="mt-1 text-xs" style={{ color: G.red }}>{error}</p>}
    </div>
  );
}

function Alert({ failure, alertRef }: { failure: Failure; alertRef: React.RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={alertRef} role="alert" tabIndex={-1} className="rounded-xl px-4 py-3 text-sm outline-none"
      style={{ background: G.redBg, border: `1px solid ${G.redBorder}`, color: G.ink }}>
      <p className="font-semibold" style={{ color: G.red }}>{failure.retryable ? "Not confirmed yet" : "Your report was not sent"}</p>
      <p className="mt-1">{failure.message}</p>
    </div>
  );
}

function SentNotice({ sent, outstandingCents, businessName, noticeRef, onAnother }: {
  sent: Sent; outstandingCents: number; businessName: string; noticeRef: React.RefObject<HTMLDivElement | null>; onAnother: () => void;
}) {
  return (
    <div ref={noticeRef} role="status" tabIndex={-1} className="rounded-xl px-4 py-4 outline-none" style={{ background: G.greenBg, border: `1px solid ${G.greenBorder}` }}>
      <p className="text-base font-semibold" style={{ color: G.green }}>Payment reported — awaiting verification.</p>
      <p className="mt-1 text-sm" style={{ color: G.ink }}>Your report has been saved. The studio will verify the payment and update your invoice.</p>
      <dl className="mt-3 grid gap-1 text-sm" style={{ color: G.ink }}>
        <div className="flex justify-between gap-4"><dt style={{ color: G.inkSoft }}>You reported</dt><dd style={{ fontFamily: G.mono }}>{formatCents(sent.amountCents)} by {sent.method}</dd></div>
        <div className="flex justify-between gap-4"><dt style={{ color: G.inkSoft }}>Balance, not yet verified</dt><dd style={{ fontFamily: G.mono }}>{formatCents(outstandingCents)}</dd></div>
      </dl>
      <p className="mt-3 text-xs" style={{ color: G.inkSoft }}>The balance stays as it is until {businessName} confirms the money arrived.</p>
      <button type="button" className={`${GHOST} mt-3`} onClick={onAnother}>Report a separate payment</button>
    </div>
  );
}

function DuplicateNotice({ busy, noticeRef, onSeparate, onClose }: { busy: boolean; noticeRef: React.RefObject<HTMLDivElement | null>; onSeparate: () => void; onClose: () => void }) {
  return (
    <div ref={noticeRef} role="alert" tabIndex={-1} className="rounded-xl px-4 py-3 text-sm outline-none" style={{ background: G.accentBg, border: `1px solid ${G.accentBorder}`, color: G.ink }}>
      <p className="font-semibold">You already reported this payment.</p>
      <p className="mt-1">A report for the same amount and method is waiting to be verified, so nothing new was sent. Only continue if you made a second, separate transfer.</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <button type="button" className={GHOST} aria-disabled={busy} onClick={() => { if (!busy) onSeparate(); }}>This is a separate payment: notify studio</button>
        <button type="button" className={GHOST} aria-disabled={busy} onClick={() => { if (!busy) onClose(); }}>It is the same payment</button>
      </div>
    </div>
  );
}

interface IdleProps extends Pick<ReportPaymentProps, "mode" | "reports" | "businessName"> {
  startRef: React.RefObject<HTMLButtonElement | null>;
  onStart: (separate: boolean) => void;
}

function IdleStep({ mode, reports, businessName, startRef, onStart }: IdleProps) {
  const noteId = useId();
  if (mode === "practice") return <p className="text-sm" style={{ color: G.inkSoft }}>{PRACTICE_PAY_AFTER}</p>;
  if (mode === "reports_off") {
    return <p className="text-sm" style={{ color: G.inkSoft }}>{businessName} confirms each payment once it arrives, and this invoice updates then.</p>;
  }
  if (!reports.canReport) {
    return <p className="text-sm" style={{ color: G.inkSoft }}>Your reported payments are waiting to be verified. If something looks wrong, contact {businessName}.</p>;
  }
  const again = reports.pending.length > 0;
  const off = mode !== "live";
  return (
    <div>
      <p className="mb-3 text-sm" style={{ color: G.inkSoft }}>
        {again ? "You have already reported a payment. Report again only for a second, separate transfer." : `Once you have paid in your own app, let ${businessName} know so the payment can be verified.`}
      </p>
      {/* Off in a preview, but still reachable by keyboard so the reason beside it is heard. */}
      <button ref={startRef} type="button" className={again ? GHOST : "gp-btn w-full sm:w-auto"} aria-disabled={off} aria-describedby={off ? noteId : undefined}
        style={off ? { opacity: 0.55, cursor: "not-allowed" } : undefined} onClick={() => { if (!off) onStart(again); }}>
        {again ? "Report a separate payment" : "I’ve sent my payment"}
      </button>
      {off && <p id={noteId} className="mt-2 text-xs" style={{ color: G.inkSoft }}>{PAY_MODE_NOTES[mode]}</p>}
    </div>
  );
}

interface ReviewProps {
  form: Form;
  methods: readonly PaymentMethodInstructions[];
  outstandingCents: number;
  busy: boolean;
  showErrors: boolean;
  formRef: React.RefObject<HTMLFormElement | null>;
  amountRef: React.RefObject<HTMLInputElement | null>;
  onChange: (patch: Partial<Form>) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

/** One method needs no choosing; two are a real question. */
function PaidWith({ form, methods, onChange }: Pick<ReviewProps, "form" | "methods" | "onChange">) {
  if (methods.length > 1) return <MethodPicker methods={methods} selected={form.method} onSelect={(method) => onChange({ method })} legend="How you paid" />;
  return <p className="text-sm" style={{ color: G.ink }}>Paid by <strong>{methods[0]?.label}</strong></p>;
}

function ReviewStep({ form, methods, outstandingCents, busy, showErrors, formRef, amountRef, onChange, onSubmit, onCancel }: ReviewProps) {
  const amountError = showErrors ? reportAmountProblem(form.amount, outstandingCents) : null;
  const nameError = showErrors ? reportTextProblem(form.payerName) : null;
  const referenceError = showErrors ? reportTextProblem(form.reference) : null;
  return (
    <form ref={formRef} noValidate onSubmit={(event) => { event.preventDefault(); onSubmit(); }} className="space-y-4">
      <PaidWith form={form} methods={methods} onChange={onChange} />
      <Field label="Amount you sent" error={amountError}>
        {(id, describedBy) => (
          <input ref={amountRef} id={id} className="gp-input" inputMode="decimal" autoComplete="off" value={form.amount} aria-required="true" aria-invalid={!!amountError}
            aria-describedby={describedBy} onChange={(event) => onChange({ amount: event.target.value })} style={{ fontFamily: G.mono, maxWidth: "14rem" }} />
        )}
      </Field>
      <Field label="Name on the payment" optional error={nameError}>
        {(id, describedBy) => <input id={id} className="gp-input" autoComplete="name" maxLength={120} value={form.payerName} aria-invalid={!!nameError} aria-describedby={describedBy} onChange={(event) => onChange({ payerName: event.target.value })} />}
      </Field>
      <Field label="Confirmation or reference" optional error={referenceError}>
        {(id, describedBy) => <input id={id} className="gp-input" autoComplete="off" maxLength={120} value={form.reference} aria-invalid={!!referenceError} aria-describedby={describedBy} onChange={(event) => onChange({ reference: event.target.value })} />}
      </Field>
      <p className="text-sm" style={{ color: G.ink }}>{CONFIRM_COPY}</p>
      <div className="flex flex-wrap gap-2">
        {/* Never natively disabled: a disabled button drops keyboard focus mid-send. The flow itself ignores a second press. */}
        <button type="submit" className="gp-btn" aria-disabled={busy} style={busy ? { opacity: 0.7 } : undefined}>{busy ? "Notifying…" : "Notify studio"}</button>
        <button type="button" className={GHOST} aria-disabled={busy} onClick={() => { if (!busy) onCancel(); }}>Cancel</button>
      </div>
      <p role="status" className="sr-only">{busy ? "Sending your report to the studio…" : ""}</p>
    </form>
  );
}

/** One key per payment. `separate` says the client called it a different transfer from the one they reported before. */
interface ReportKey { value: string; separate: boolean }

const blankForm = (method: ClientPaymentMethod, cents: number): Form => ({ method, amount: centsToAmountText(cents), payerName: "", reference: "" });
const formProblem = (form: Form, outstandingCents: number) =>
  reportAmountProblem(form.amount, outstandingCents) ?? reportTextProblem(form.payerName) ?? reportTextProblem(form.reference);
const requestFor = (form: Form, key: ReportKey, confirmedSeparate: boolean): ReportRequest => ({
  idempotency_key: key.value, method: form.method, amount: form.amount.trim(), payer_name: form.payerName.trim(), reference: form.reference.trim(),
  separate_transfer: key.separate || confirmedSeparate,
});

/** The form a client fills in, and whether its problems are showing yet. */
function useReportForm(method: ClientPaymentMethod, cents: number) {
  const [form, setForm] = useState<Form>(() => blankForm(method, cents));
  const [showErrors, setShowErrors] = useState(false);
  // Counts refused submissions, so the view can take the person to the first field that needs fixing.
  const [refusals, setRefusals] = useState(0);
  return {
    form, showErrors, refusals,
    change: (patch: Partial<Form>) => setForm((current) => ({ ...current, ...patch })),
    reset: (toMethod: ClientPaymentMethod, toCents: number) => { setForm(blankForm(toMethod, toCents)); setShowErrors(false); },
    /** True when the form may be sent. Otherwise its problems are shown and focus is asked to move to the first. */
    check: (outstandingCents: number) => {
      setShowErrors(true);
      if (!formProblem(form, outstandingCents)) return true;
      setRefusals((count) => count + 1);
      return false;
    },
  };
}

function useReportFlow(props: ReportPaymentProps) {
  const { token, selectedMethod, dueNowCents, outstandingCents, methods, onReported } = props;
  const fields = useReportForm(selectedMethod, dueNowCents);
  const [step, setStep] = useState<Step>("idle");
  const [key, setKey] = useState<ReportKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [duplicate, setDuplicate] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const sending = useRef(false);

  const start = (asSeparate: boolean) => {
    fields.reset(selectedMethod, Math.min(dueNowCents, outstandingCents));
    // An unanswered attempt keeps its key, so trying again cannot report one payment twice.
    // A separate transfer is a different payment and never reuses the key of an earlier one.
    setKey((current) => (current && current.separate === asSeparate ? current : { value: crypto.randomUUID(), separate: asSeparate }));
    setFailure(null);
    setDuplicate(false);
    setStep("review");
  };

  const finish = (result: Extract<ReportResult, { ok: true }>) => {
    onReported(result.reports);
    if (result.outcome === "duplicate_pending") return setDuplicate(true);
    const label = methods.find((entry) => entry.method === fields.form.method)?.label ?? fields.form.method;
    setSent({ method: label, amountCents: parseMoneyToCents(fields.form.amount) ?? 0 });
    // The next report, if there ever is one, is a different payment and gets a key of its own.
    setKey(null);
    setDuplicate(false);
    setStep("sent");
  };

  const submit = async (confirmedSeparate: boolean) => {
    if (!fields.check(outstandingCents) || !key || sending.current) return;
    sending.current = true;
    setBusy(true);
    setFailure(null);
    const result = await sendPaymentReport(token, requestFor(fields.form, key, confirmedSeparate));
    sending.current = false;
    setBusy(false);
    if (result.ok) finish(result);
    else setFailure(result);
  };

  return {
    step, busy, failure, duplicate, sent, start, submit, form: fields.form, showErrors: fields.showErrors, refusals: fields.refusals, change: fields.change,
    cancel: () => { setStep(sent ? "sent" : "idle"); setFailure(null); setDuplicate(false); },
  };
}

/** Whoever cannot see the screen change is taken to what changed: the form, its first problem, the alert, the result. */
function useFlowFocus(flow: ReturnType<typeof useReportFlow>) {
  const refs = {
    alert: useRef<HTMLDivElement | null>(null), notice: useRef<HTMLDivElement | null>(null), duplicate: useRef<HTMLDivElement | null>(null),
    start: useRef<HTMLButtonElement | null>(null), amount: useRef<HTMLInputElement | null>(null), form: useRef<HTMLFormElement | null>(null),
  };
  const { alert, notice, duplicate, start, amount, form } = refs;
  const shown = useRef(flow.step);
  useEffect(() => {
    if (shown.current === flow.step) return;
    shown.current = flow.step;
    if (flow.step === "review") amount.current?.focus();
    else if (flow.step === "sent") notice.current?.focus();
    else start.current?.focus();
  }, [flow.step, amount, notice, start]);
  useEffect(() => { if (flow.failure) alert.current?.focus(); }, [flow.failure, alert]);
  useEffect(() => { if (flow.duplicate) duplicate.current?.focus(); }, [flow.duplicate, duplicate]);
  useEffect(() => { if (flow.refusals) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(); }, [flow.refusals, form]);
  return refs;
}

export function ReportPayment(props: ReportPaymentProps) {
  const flow = useReportFlow(props);
  const refs = useFlowFocus(flow);
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="mt-6 pt-6" style={{ borderTop: `1px solid ${G.border}` }}>
      <h3 id={headingId} className="mb-3 text-sm font-semibold" style={{ color: G.ink }}>After you pay</h3>
      {flow.step === "idle" && <IdleStep mode={props.mode} reports={props.reports} businessName={props.businessName} startRef={refs.start} onStart={flow.start} />}
      {flow.step === "sent" && flow.sent && (
        <SentNotice sent={flow.sent} outstandingCents={props.outstandingCents} businessName={props.businessName} noticeRef={refs.notice} onAnother={() => flow.start(true)} />
      )}
      {flow.step === "review" && (
        <div className="space-y-4">
          {flow.failure && <Alert failure={flow.failure} alertRef={refs.alert} />}
          {flow.duplicate
            ? <DuplicateNotice busy={flow.busy} noticeRef={refs.duplicate} onSeparate={() => void flow.submit(true)} onClose={flow.cancel} />
            : <ReviewStep form={flow.form} methods={props.methods} outstandingCents={props.outstandingCents} busy={flow.busy} showErrors={flow.showErrors}
                formRef={refs.form} amountRef={refs.amount} onChange={flow.change} onSubmit={() => void flow.submit(false)} onCancel={flow.cancel} />}
        </div>
      )}
    </section>
  );
}
