"use client";
// The payment schedule: how the total is split and when each part is due.
// It has to add up to the total before the invoice can be issued.

import { useState, type ReactNode } from "react";
import { T } from "@/app/admin/adminTheme";
import { INVOICE_SCHEDULE_KINDS, type InvoiceScheduleKind } from "@/lib/invoices/constants";
import { formatCents } from "@/lib/invoices/money";
import { rebalanceSchedule, scheduleDifferenceCents } from "@/lib/invoices/schedule";
import type { InvoiceScheduleInput } from "@/lib/invoices/types";
import { centsForPercent, NEW_PAYMENT, percentOfTotal, presetSchedule, removeAt, replaceAt, totalOf, type EditorForm, type SchedulePreset } from "./editorState";
import { DeadlineField } from "./DeadlineField";
import { Button, inputClass, inputStyle, MoneyInput, Notice } from "./ui";

const KIND_LABELS: Record<InvoiceScheduleKind, string> = { retainer: "Retainer", balance: "Balance", installment: "Installment", full: "In full" };
const PRESETS: readonly { key: SchedulePreset; label: string }[] = [
  { key: "retainer", label: "50% retainer + balance" }, { key: "full", label: "Paid in full" }, { key: "two", label: "2 equal payments" }, { key: "three", label: "3 equal payments" },
];

/** The payment as a share of the total. Typing a share sets the amount; the amount stays the stored figure. */
function PercentInput({ label, amountCents, totalCents, onChange }: { label: string; amountCents: number; totalCents: number; onChange: (cents: number) => void }) {
  const shown = percentOfTotal(amountCents, totalCents);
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
        className={`${inputClass} text-right tabular-nums`} style={{ ...inputStyle, borderColor: invalid ? T.red : T.border }}
        onChange={(event) => setTyped(event.target.value)} onBlur={commit} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); commit(); } }} />
      <span aria-hidden className="text-sm" style={{ color: T.inkSoft }}>%</span>
    </span>
  );
}

interface RowProps { row: InvoiceScheduleInput; index: number; totalCents: number; onEdit: (patch: Partial<InvoiceScheduleInput>) => void; onRemove: () => void }

const cellLabel = "mb-1 block text-[11px] font-bold uppercase tracking-[0.1em]";

/** One control of a payment under a visible caption. Each control carries its own full name ("Payment 2 amount") for a screen reader. */
function Cell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <span aria-hidden className={cellLabel} style={{ color: T.inkFaint }}>{label}</span>
      {children}
    </div>
  );
}

function PaymentRow({ row, index, totalCents, onEdit, onRemove }: RowProps) {
  const label = `Payment ${index + 1}`;
  return (
    <li className="space-y-3 rounded-xl p-3" style={{ background: T.inset, border: `1px solid ${T.border}` }}>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <Cell label="Description">
          <input aria-label={`${label} description`} value={row.label} onChange={(event) => onEdit({ label: event.target.value })} className={inputClass} style={inputStyle} />
        </Cell>
        <Cell label="Type">
          <select aria-label={`${label} type`} value={row.kind} onChange={(event) => onEdit({ kind: event.target.value as InvoiceScheduleKind })} className={inputClass} style={{ ...inputStyle, colorScheme: "dark" }}>
            {INVOICE_SCHEDULE_KINDS.map((kind) => <option key={kind} value={kind}>{KIND_LABELS[kind]}</option>)}
          </select>
        </Cell>
      </div>
      <div className="grid items-end gap-3 sm:grid-cols-[8rem_6rem_minmax(0,1fr)_auto]">
        <Cell label="Amount"><MoneyInput ariaLabel={`${label} amount`} cents={row.amount_cents} onChange={(cents) => onEdit({ amount_cents: cents })} /></Cell>
        <Cell label="Share"><PercentInput label={label} amountCents={row.amount_cents} totalCents={totalCents} onChange={(cents) => onEdit({ amount_cents: cents })} /></Cell>
        <Cell label="Due date"><DeadlineField bare label={`${label} due date`} value={row.due_date} onChange={(value) => onEdit({ due_date: value })} /></Cell>
        <Button kind="quiet" aria-label={`Remove ${label}`} onClick={onRemove} style={{ color: T.red }}>Remove</Button>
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

export function InvoiceScheduleEditor({ form, onChange }: { form: EditorForm; onChange: (schedule: InvoiceScheduleInput[]) => void }) {
  const { schedule } = form;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((preset) => (
          <Button key={preset.key} small kind="quiet" style={{ border: `1px dashed ${T.border}` }} disabled={totalOf(form) <= 0} onClick={() => onChange(presetSchedule(form, preset.key))}>
            {preset.label}
          </Button>
        ))}
      </div>
      {schedule.length ? (
        <ul className="space-y-2">
          {schedule.map((row, index) => (
            <PaymentRow key={index} row={row} index={index} totalCents={totalOf(form)}
              onEdit={(patch) => onChange(replaceAt(schedule, index, { ...row, ...patch }))}
              onRemove={() => onChange(removeAt(schedule, index))} />
          ))}
        </ul>
      ) : <p className="text-sm" style={{ color: T.inkSoft }}>No payments scheduled yet. Pick a split above once the invoice has a total.</p>}
      <Mismatch form={form} onChange={onChange} />
      <Button small onClick={() => onChange([...schedule, { ...NEW_PAYMENT, label: `Payment ${schedule.length + 1}` }])}>+ Payment</Button>
    </div>
  );
}
