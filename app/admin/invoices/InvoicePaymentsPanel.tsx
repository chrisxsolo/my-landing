"use client";
// What has been received on an invoice, against its schedule. Payments are
// recorded here by hand after the photographer has verified them; a mistake
// is reversed with a reason, never deleted.

import { useState } from "react";
import { T } from "@/app/admin/adminTheme";
import { formatLongDate } from "@/lib/invoices/document";
import { formatCents } from "@/lib/invoices/money";
import type { InstallmentState, InstallmentStatus } from "@/lib/invoices/schedule";
import type { InvoicePaymentRow } from "@/lib/invoices/types";
import type { InvoiceDetailResponse } from "./invoicesApi";
import { Button, Dialog, Notice, Panel, PanelTitle, TextField, TONES } from "./ui";

const INSTALLMENT_TONES: Record<InstallmentStatus, keyof typeof TONES> = { paid: "green", partially_paid: "amber", unpaid: "neutral", overdue: "red" };
const INSTALLMENT_LABELS: Record<InstallmentStatus, string> = { paid: "Paid", partially_paid: "Partially paid", unpaid: "Unpaid", overdue: "Overdue" };

function Installment({ line }: { line: InstallmentState }) {
  const tone = TONES[INSTALLMENT_TONES[line.status]];
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2" style={{ borderTop: `1px solid ${T.rowBorder}` }}>
      <span className="min-w-0">
        <span className="block text-sm font-semibold" style={{ color: T.ink }}>{line.label}</span>
        <span className="block text-xs" style={{ color: T.inkSoft }}>
          {line.status === "paid" && line.receivedOn ? `Received ${formatLongDate(line.receivedOn)}` : line.due_date ? `Due ${formatLongDate(line.due_date)}` : "No due date"}
          {line.status === "partially_paid" || (line.status === "overdue" && line.paidCents > 0) ? ` · ${formatCents(line.remainingCents)} left` : ""}
        </span>
      </span>
      <span className="flex items-center gap-3">
        <span className="text-sm tabular-nums" style={{ color: T.ink, fontFamily: T.mono }}>{formatCents(line.amount_cents)}</span>
        <span className="rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em]" style={{ color: tone.color, background: tone.bg }}>{INSTALLMENT_LABELS[line.status]}</span>
      </span>
    </li>
  );
}

function PaymentLine({ payment, onReverse }: { payment: InvoicePaymentRow; onReverse: (() => void) | null }) {
  const active = payment.status === "active";
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2" style={{ borderTop: `1px solid ${T.rowBorder}` }}>
      <span className="min-w-0">
        <span className="block text-sm" style={{ color: active ? T.ink : T.inkFaint, textDecoration: active ? undefined : "line-through" }}>
          <span className="tabular-nums" style={{ fontFamily: T.mono }}>{formatCents(payment.amount_cents)}</span> · {payment.method} · {formatLongDate(payment.paid_at)}
        </span>
        <span className="block truncate text-xs" style={{ color: T.inkSoft }}>{active ? payment.note : `Reversed · ${payment.note}`}</span>
      </span>
      {active && onReverse && <Button small kind="quiet" style={{ color: T.red }} onClick={onReverse}>Reverse</Button>}
    </li>
  );
}

function ReverseDialog({ payment, onClose, onConfirm }: { payment: InvoicePaymentRow; onClose: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <Dialog title="Reverse this payment?" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm" style={{ color: T.inkSoft }}>
          {formatCents(payment.amount_cents)} via {payment.method} will come off this invoice and out of revenue. The record stays in the ledger, marked reversed, with your reason.
        </p>
        <TextField label="Reason" value={reason} onChange={setReason} placeholder="e.g. Recorded on the wrong invoice" />
        <div className="flex justify-end gap-2">
          <Button kind="quiet" onClick={onClose}>Keep it</Button>
          <Button kind="danger" disabled={reason.trim().length < 3} onClick={() => onConfirm(reason.trim())}>Reverse payment</Button>
        </div>
      </div>
    </Dialog>
  );
}

interface Props {
  detail: InvoiceDetailResponse;
  busy: boolean;
  onRecord: () => void;
  onReverse: (paymentId: number, reason: string) => void;
  onAttach: (paymentId: number) => void;
}

export function InvoicePaymentsPanel({ detail, busy, onRecord, onReverse, onAttach }: Props) {
  const [reversing, setReversing] = useState<InvoicePaymentRow | null>(null);
  const { standing, record, unattached } = detail;
  const issued = record.invoice.status === "sent";
  return (
    <Panel>
      <PanelTitle kicker="Verified by you" title="Payments"
        right={issued && <Button kind="primary" small disabled={busy} onClick={onRecord}>Record a payment</Button>} />
      <div className="grid grid-cols-3 gap-3 text-center">
        {[["Total", record.invoice.total_cents, T.ink], ["Paid", standing.paidCents, T.green], ["Outstanding", standing.outstandingCents, standing.overdueCents > 0 ? T.red : T.ink]].map(([label, cents, color]) => (
          <div key={label as string} className="rounded-xl p-3" style={{ background: T.inset }}>
            <p className="text-[10px] font-black uppercase tracking-[0.14em]" style={{ color: T.inkFaint }}>{label}</p>
            <p className="mt-1 text-lg tabular-nums" style={{ color: color as string, fontFamily: T.mono }}>{formatCents(cents as number)}</p>
          </div>
        ))}
      </div>
      {standing.creditCents > 0 && <div className="mt-3"><Notice tone="amber">{formatCents(standing.creditCents)} more than the total has been recorded on this invoice.</Notice></div>}
      {!issued && record.invoice.status === "draft" && <p className="mt-3 text-sm" style={{ color: T.inkSoft }}>Payments can be recorded once the invoice is issued.</p>}
      {standing.installments.length > 0 && <ul className="mt-4">{standing.installments.map((line) => <Installment key={line.position} line={line} />)}</ul>}
      {record.payments.length > 0 && (
        <>
          <p className="mt-5 text-[10px] font-black uppercase tracking-[0.14em]" style={{ color: T.inkFaint }}>Received</p>
          <ul>{record.payments.map((payment) => <PaymentLine key={payment.id} payment={payment} onReverse={issued ? () => setReversing(payment) : null} />)}</ul>
        </>
      )}
      {issued && unattached.length > 0 && (
        <div className="mt-5">
          <Notice tone="blue">
            <p>This booking already has payments in the ledger that are not on an invoice. Apply one only if it was for this invoice.</p>
            <ul className="mt-2 space-y-1">
              {unattached.map((payment) => (
                <li key={payment.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span style={{ fontFamily: T.mono }}>{formatCents(payment.amount_cents)} · {payment.method} · {formatLongDate(payment.paid_at)}</span>
                  <Button small disabled={busy} onClick={() => onAttach(payment.id)}>Apply to this invoice</Button>
                </li>
              ))}
            </ul>
          </Notice>
        </div>
      )}
      {reversing && <ReverseDialog payment={reversing} onClose={() => setReversing(null)} onConfirm={(reason) => { onReverse(reversing.id, reason); setReversing(null); }} />}
    </Panel>
  );
}
