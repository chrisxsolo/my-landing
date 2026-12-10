"use client";
// The payment schedule: how the total is split and when each part is due.
// It has to add up to the total before the invoice can be issued.

import { useState } from "react";
import { C } from "@/lib/colors";
import styles from "./invoiceWorkspace.module.css";
import { T } from "./editorTheme";
import { INVOICE_SCHEDULE_KINDS, type InvoiceScheduleKind } from "@/lib/invoices/constants";
import { formatCents } from "@/lib/invoices/money";
import { rebalanceSchedule, scheduleDifferenceCents } from "@/lib/invoices/schedule";
import type { InvoiceScheduleInput } from "@/lib/invoices/types";
import { addPayment, centsForPercent, editPayment, percentOfTotal, presetSchedule, removeAt, totalOf, type EditorForm, type SchedulePreset } from "./editorState";
import { DeadlineField } from "./DeadlineField";
import { Button, inputClass, inputStyle, MoneyInput, Notice } from "./ui";

const KIND_LABELS: Record<InvoiceScheduleKind, string> = { retainer: "Retainer", balance: "Balance", installment: "Installment", full: "In full" };
const PRESETS: readonly { key: SchedulePreset; label: string }[] = [
  { key: "retainer", label: "50% retainer + balance" }, { key: "full", label: "Single payment" }, { key: "two", label: "2 equal payments" }, { key: "three", label: "3 equal payments" },
];

/** The payment as a share of the total. Typing a share sets the amount; the amount stays the stored figure. */
function PercentInput({ label, amountCents, totalCents, onChange }: { label: string; amountCents: number; totalCents: number; onChange: (cents: number) => void }) {
  const percent = percentOfTotal(amountCents, totalCents);
  const shown = percent ? Number(percent).toFixed(2) : "";
  const [typed, setTyped] = useState<string | null>(null);
  const invalid = typed !== null && centsForPercent(typed, totalCents) === null;
  const commit = () => {
    // The share shown is rounded: typing the same figure back must not move the amount by a cent.
    const cents = typed === null || typed.trim() === shown ? null : centsForPercent(typed, totalCents);
    if (cents !== null && cents !== amountCents) onChange(cents);
    setTyped(null);
  };
  return (
    <span className="flex items-center gap-1">
      <input aria-label={`${label} percent of total`} inputMode="decimal" disabled={totalCents <= 0} title={totalCents <= 0 ? "Add items first" : undefined} aria-invalid={invalid} value={typed ?? shown}
        className={`${inputClass} text-right tabular-nums`} style={{ ...inputStyle, color: T.inkFaint, borderColor: invalid ? T.red : T.border }}
        onChange={(event) => setTyped(event.target.value)} onBlur={commit} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); commit(); } }} />
      <span aria-hidden className="text-sm" style={{ color: T.inkSoft }}>%</span>
    </span>
  );
}

interface RowProps { row: InvoiceScheduleInput; index: number; count: number; totalCents: number; onEdit: (patch: Partial<InvoiceScheduleInput>) => void; onRemove: () => void }

function PaymentRow({ row, index, count, totalCents, onEdit, onRemove }: RowProps) {
  const label = `Payment ${index + 1}`;
  return (
    <li className={`${styles.paymentRow} ${index === count - 1 ? styles.finalPayment : ""}`}>
      <div className={styles.scheduleGrid}>
        <span className="text-base" style={{ color: T.inkSoft }}>{index + 1} of {count}</span>
        <div className={styles.paymentAmount}>
          <MoneyInput ariaLabel={`${label} amount`} cents={row.amount_cents} onChange={cents => onEdit({ amount_cents: cents })} />
          <PercentInput label={label} amountCents={row.amount_cents} totalCents={totalCents} onChange={cents => onEdit({ amount_cents: cents })} />
        </div>
        <DeadlineField calendar bare label={`${label} due date`} value={row.due_date} onChange={value => onEdit({ due_date: value })} />
        <Button kind="quiet" className="!px-0 text-xl" aria-label={`Remove ${label}`} onClick={onRemove} disabled={count === 1}>×</Button>
      </div>
    </li>
  );
}

function Mismatch({ form, onChange }: { form: EditorForm; onChange: (schedule: InvoiceScheduleInput[]) => void }) {
  const total = totalOf(form);
  const difference = scheduleDifferenceCents(form.schedule, total);
  if (!form.schedule.length || difference === 0) return null;
  const fixed = rebalanceSchedule(form.schedule, total);
  return (
    <Notice tone="amber">
      <p>
        The schedule adds up to <strong>{formatCents(total + difference)}</strong>; the invoice total is <strong>{formatCents(total)}</strong>
        {" "}({formatCents(Math.abs(difference))} {difference > 0 ? "too much" : "short"}).
      </p>
      {fixed && <Button small className="mt-2" onClick={() => onChange(fixed)}>Put the difference on the last payment</Button>}
    </Notice>
  );
}

export function InvoiceScheduleEditor({ form, onChange, onFinalDate }: {
  form: EditorForm; onChange: (schedule: InvoiceScheduleInput[]) => void; onFinalDate?: (date: string | null) => void;
}) {
  const { schedule } = form;
  const enabled = schedule.length !== 1;
  const edit = (index: number, patch: Partial<InvoiceScheduleInput>) => {
    if (patch.due_date !== undefined && index === schedule.length - 1 && onFinalDate) onFinalDate(patch.due_date);
    else onChange(editPayment(form, index, patch));
  };
  const remove = (index: number) => {
    const remaining = removeAt(schedule, index).map((row, at, rows) =>
      at === rows.length - 1 ? { ...row, due_date: form.fields.due_date } : row);
    onChange(remaining.length === 1 ? presetSchedule(form, "full") : rebalanceSchedule(remaining, totalOf(form)) ?? remaining);
  };
  return (
    <div className="space-y-5">
      <h4 className="text-base font-semibold">Payment Schedule</h4>
      <button type="button" role="switch" aria-label="Payment Schedule" aria-checked={enabled} disabled={totalOf(form) <= 0}
        onClick={() => onChange(presetSchedule(form, enabled ? "full" : "retainer"))} className="flex items-center gap-3 disabled:opacity-50">
        <span className="flex h-7 w-12 items-center rounded-full p-1" style={{ background: enabled ? C.invoiceEditor.accent : C.document.borderStrong }}>
          <span className={`h-5 w-5 rounded-full transition-transform ${enabled ? "translate-x-5" : ""}`} style={{ background: C.white }} />
        </span><span className="text-sm">{enabled ? "On" : "Off · single payment"}</span>
      </button>
      <p className="text-sm" style={{ color: T.inkFaint }}>Use payment schedule to collect deposits/retainers, or set up installments.</p>
      <div className={`${styles.scheduleGrid} !mt-10 px-[26px] text-xs font-semibold uppercase tracking-[0.08em] ${styles.columnHeadings}`} style={{ color: T.inkFaint }}><span>Payment</span><span>Amount</span><span>Due date</span><span /></div>
      {schedule.length ? <ul className="space-y-2">
        {schedule.map((row, index) => <PaymentRow key={index} row={row} index={index} count={schedule.length} totalCents={totalOf(form)} onEdit={patch => edit(index, patch)} onRemove={() => remove(index)} />)}
      </ul> : <p className="text-sm" style={{ color: T.inkFaint }}>Add a price to create the two-payment schedule automatically.</p>}
      <Button kind="quiet" disabled={totalOf(form) <= 0 || schedule.length >= 24 || (schedule.at(-1)?.amount_cents ?? 0) < 2} style={{ color: T.amber }} onClick={() => onChange(addPayment(form))}>⊕ Add another payment</Button>
      <details className="text-sm" style={{ color: T.inkFaint }}><summary className="cursor-pointer">Customize schedule</summary>
        <div className="my-3 flex flex-wrap gap-2">{PRESETS.map(preset => <Button key={preset.key} small kind="quiet" disabled={totalOf(form) <= 0} onClick={() => onChange(presetSchedule(form, preset.key))}>{preset.label}</Button>)}</div>
        {schedule.map((row, index) => <div key={index} className="mb-2 grid gap-2 sm:grid-cols-2">
          <input aria-label={`Payment ${index + 1} description`} className={inputClass} style={inputStyle} value={row.label} onChange={event => edit(index, { label: event.target.value })} />
          <select aria-label={`Payment ${index + 1} type`} className={inputClass} style={inputStyle} value={row.kind} onChange={event => edit(index, { kind: event.target.value as InvoiceScheduleKind })}>{INVOICE_SCHEDULE_KINDS.map(kind => <option key={kind} value={kind}>{KIND_LABELS[kind]}</option>)}</select>
        </div>)}
      </details>
      <Mismatch form={form} onChange={onChange} />
    </div>
  );
}
