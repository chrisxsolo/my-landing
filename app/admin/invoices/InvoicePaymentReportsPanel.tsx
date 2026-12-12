"use client";
import { PT } from "@/lib/pacific";
// Payments a client says they sent. Each one is a claim waiting for the
// photographer: it is not money, it is not in the totals, and it changes
// nothing until a real payment is recorded or the report is dismissed.

import { useState } from "react";
import { T } from "./editorTheme";
import { LEDGER_METHOD_FOR, type PaymentReportNoticeStatus } from "@/lib/invoices/constants";
import { formatLongDate } from "@/lib/invoices/document";
import { formatCents } from "@/lib/invoices/money";
import type { InvoicePaymentReportRow, InvoicePaymentRow } from "@/lib/invoices/types";
import type { InvoiceDetailResponse } from "./invoicesApi";
import { Button, Dialog, Notice, Panel, PanelTitle, TextField, TONES } from "./ui";

const NOTICE_LABELS: Record<PaymentReportNoticeStatus, { label: string; tone: keyof typeof TONES }> = {
  queued: { label: "Email to you queued", tone: "neutral" },
  sending: { label: "Emailing you…", tone: "neutral" },
  sent: { label: "Emailed to you", tone: "green" },
  failed: { label: "Email failed, will retry", tone: "amber" },
  exhausted: { label: "Email could not be sent", tone: "red" },
};
const RETRYABLE: readonly PaymentReportNoticeStatus[] = ["queued", "failed", "exhausted"];
const CLOSED_SHOWN = 5;

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: PT, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export interface ReportHandlers {
  review: (report: InvoicePaymentReportRow) => void;
  dismiss: (reportId: string, note: string) => void;
  link: (reportId: string, paymentId: number) => void;
  retryNotice: (reportId: string) => void;
}

function DismissDialog({ report, onClose, onConfirm }: { report: InvoicePaymentReportRow; onClose: () => void; onConfirm: (note: string) => void }) {
  const [note, setNote] = useState("");
  return (
    <Dialog title="Dismiss this payment report?" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm" style={{ color: T.inkSoft }}>
          The client&rsquo;s report of {formatCents(report.amount_cents)} by {LEDGER_METHOD_FOR[report.method]}{" "}is closed without a payment. Nothing on the invoice or in the ledger changes,
          and the client&rsquo;s page tells them the report was closed so they can contact you or report again.
        </p>
        <TextField label="Why (kept in the history, not shown to the client)" value={note} onChange={setNote} placeholder="e.g. No transfer arrived" />
        <div className="flex justify-end gap-2">
          <Button kind="quiet" onClick={onClose}>Keep it open</Button>
          <Button kind="danger" onClick={() => onConfirm(note.trim())}>Dismiss report</Button>
        </div>
      </div>
    </Dialog>
  );
}

function LinkDialog({ report, payments, onClose, onConfirm }: { report: InvoicePaymentReportRow; payments: InvoicePaymentRow[]; onClose: () => void; onConfirm: (paymentId: number) => void }) {
  const [chosen, setChosen] = useState<number | null>(payments.length === 1 ? payments[0].id : null);
  return (
    <Dialog title="Link to a payment already recorded" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm" style={{ color: T.inkSoft }}>
          Choose the recorded payment this report of {formatCents(report.amount_cents)} is about. This only closes the report: it adds no money and changes no totals.
        </p>
        <fieldset className="space-y-2">
          <legend className="sr-only">Recorded payments on this invoice</legend>
          {payments.map((payment) => (
            <label key={payment.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm" style={{ background: T.inset, color: T.ink }}>
              <input type="radio" name="report-payment" checked={chosen === payment.id} onChange={() => setChosen(payment.id)} />
              <span style={{ fontFamily: T.mono }}>{formatCents(payment.amount_cents)} · {payment.method} · {formatLongDate(payment.paid_at)}</span>
            </label>
          ))}
        </fieldset>
        <div className="flex justify-end gap-2">
          <Button kind="quiet" onClick={onClose}>Cancel</Button>
          <Button kind="primary" disabled={chosen === null} onClick={() => chosen !== null && onConfirm(chosen)}>Link and close report</Button>
        </div>
      </div>
    </Dialog>
  );
}

function PendingReport({ report, busy, canRecord, linkable, on, onAsk }: {
  report: InvoicePaymentReportRow; busy: boolean; canRecord: boolean; linkable: boolean; on: ReportHandlers;
  onAsk: (ask: { kind: "dismiss" | "link"; report: InvoicePaymentReportRow }) => void;
}) {
  const notice = NOTICE_LABELS[report.notification_status];
  const tone = TONES[notice.tone];
  return (
    <li className="py-3" style={{ borderTop: `1px solid ${T.rowBorder}` }}>
      <p className="text-sm" style={{ color: T.ink }}>
        <span className="tabular-nums font-semibold" style={{ fontFamily: T.mono }}>{formatCents(report.amount_cents)}</span> by {LEDGER_METHOD_FOR[report.method]}
        <span style={{ color: T.inkSoft }}> · reported {when(report.reported_at)}</span>
      </p>
      {(report.payer_name || report.reference) && (
        <p className="mt-0.5 break-words text-xs" style={{ color: T.inkSoft }}>
          Client&rsquo;s words: {[report.payer_name && `name “${report.payer_name}”`, report.reference && `reference “${report.reference}”`].filter(Boolean).join(" · ")}
        </p>
      )}
      <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
        <span className="rounded-full px-2 py-0.5 font-bold uppercase tracking-[0.08em]" style={{ color: tone.color, background: tone.bg }}>{notice.label}</span>
        {report.notification_error && report.notification_status !== "sent" && <span style={{ color: T.inkSoft }}>{report.notification_error}</span>}
        {RETRYABLE.includes(report.notification_status) && <Button small kind="quiet" disabled={busy} onClick={() => on.retryNotice(report.id)}>Send the email again</Button>}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button small kind="primary" disabled={busy || !canRecord} onClick={() => on.review(report)}>Review payment</Button>
        {linkable && <Button small disabled={busy} onClick={() => onAsk({ kind: "link", report })}>Link to recorded payment</Button>}
        <Button small kind="quiet" disabled={busy} style={{ color: T.red }} onClick={() => onAsk({ kind: "dismiss", report })}>Dismiss report</Button>
      </div>
    </li>
  );
}

function ClosedReport({ report, payment }: { report: InvoicePaymentReportRow; payment?: InvoicePaymentRow }) {
  const verified = report.status === "verified" && payment?.status === "active";
  const label = report.status === "dismissed" ? "Dismissed" : verified ? "Verified"
    : payment?.status === "voided" ? "Payment reversed" : "Payment unavailable";
  return (
    <li className="py-1.5 text-xs" style={{ borderTop: `1px solid ${T.rowBorder}`, color: T.inkSoft }}>
      <span style={{ color: verified ? T.green : T.ink }}>{label}</span> · {formatCents(report.amount_cents)} by {LEDGER_METHOD_FOR[report.method]} · reported {when(report.reported_at)}
      {report.review_note ? ` · “${report.review_note}”` : ""}
    </li>
  );
}

export function InvoicePaymentReportsPanel({ detail, busy, on }: { detail: InvoiceDetailResponse; busy: boolean; on: ReportHandlers }) {
  const [ask, setAsk] = useState<{ kind: "dismiss" | "link"; report: InvoicePaymentReportRow } | null>(null);
  const { reports, record } = detail;
  if (!reports.length) return null;
  const pending = reports.filter((report) => report.status === "pending");
  const closed = reports.filter((report) => report.status !== "pending").slice(0, CLOSED_SHOWN);
  const taken = new Set(reports.map((report) => report.payment_id).filter((id): id is number => id !== null));
  const linkablePayments = record.payments.filter((payment) => payment.status === "active" && !taken.has(payment.id));
  return (
    <Panel tone={pending.length ? "amber" : undefined}>
      <PanelTitle kicker="Reported by the client · not verified" title={pending.length ? `Payment reports to review (${pending.length})` : "Payment reports"} />
      {pending.length > 0 && (
        <Notice tone="amber">The client says this money was sent. It is not counted anywhere yet. Check your Zelle or Venmo, then record the payment or dismiss the report.</Notice>
      )}
      {pending.length > 0 && busy && <p className="mt-2 text-xs" style={{ color: T.inkSoft }}>Save or discard your edits to review these reports.</p>}
      {pending.length > 0 && record.invoice.status !== "sent" && <p className="mt-2 text-xs" style={{ color: T.inkSoft }}>A payment can only be recorded on an issued invoice. You can still dismiss a report.</p>}
      {pending.length > 0 && (
        <ul className="mt-3">
          {pending.map((report) => (
            <PendingReport key={report.id} report={report} busy={busy} canRecord={record.invoice.status === "sent"} linkable={linkablePayments.length > 0} on={on} onAsk={setAsk} />
          ))}
        </ul>
      )}
      {closed.length > 0 && (
        <>
          <p className="mt-4 text-[11px] font-black uppercase tracking-[0.14em]" style={{ color: T.inkSoft }}>Closed</p>
          <ul>{closed.map((report) => <ClosedReport key={report.id} report={report} payment={record.payments.find(p => p.id === report.payment_id)} />)}</ul>
        </>
      )}
      {ask?.kind === "dismiss" && <DismissDialog report={ask.report} onClose={() => setAsk(null)} onConfirm={(note) => { on.dismiss(ask.report.id, note); setAsk(null); }} />}
      {ask?.kind === "link" && (
        <LinkDialog report={ask.report} payments={linkablePayments} onClose={() => setAsk(null)} onConfirm={(paymentId) => { on.link(ask.report.id, paymentId); setAsk(null); }} />
      )}
    </Panel>
  );
}
