"use client";
// The payment schedule: how the total is split and when each part is due.
// It has to add up to the total before the invoice can be issued.

import { T } from "@/app/admin/adminTheme";
import { INVOICE_SCHEDULE_KINDS, type InvoiceScheduleKind } from "@/lib/invoices/constants";
import { formatCents } from "@/lib/invoices/money";
import { rebalanceSchedule, scheduleDifferenceCents } from "@/lib/invoices/schedule";
import type { InvoiceScheduleInput } from "@/lib/invoices/types";
import { NEW_PAYMENT, presetSchedule, removeAt, replaceAt, totalOf, type EditorForm, type SchedulePreset } from "./editorState";
import { Button, inputClass, inputStyle, MoneyInput, Notice } from "./ui";

const KIND_LABELS: Record<InvoiceScheduleKind, string> = { retainer: "Retainer", balance: "Balance", installment: "Installment", full: "In full" };
const PRESETS: readonly { key: SchedulePreset; label: string }[] = [
  { key: "retainer", label: "50% retainer + balance" }, { key: "full", label: "Paid in full" }, { key: "two", label: "2 equal payments" }, { key: "three", label: "3 equal payments" },
];

function PaymentRow({ row, index, onEdit, onRemove }: { row: InvoiceScheduleInput; index: number; onEdit: (patch: Partial<InvoiceScheduleInput>) => void; onRemove: () => void }) {
  const label = `Payment ${index + 1}`;
  return (
    <li className="grid items-center gap-2 rounded-xl p-3 md:grid-cols-[minmax(0,1fr)_7.5rem_8rem_9.5rem_auto]" style={{ background: T.inset, border: `1px solid ${T.border}` }}>
      <input aria-label={`${label} description`} value={row.label} onChange={(event) => onEdit({ label: event.target.value })} className={inputClass} style={inputStyle} />
      <select aria-label={`${label} type`} value={row.kind} onChange={(event) => onEdit({ kind: event.target.value as InvoiceScheduleKind })} className={inputClass} style={{ ...inputStyle, colorScheme: "dark" }}>
        {INVOICE_SCHEDULE_KINDS.map((kind) => <option key={kind} value={kind}>{KIND_LABELS[kind]}</option>)}
      </select>
      <MoneyInput ariaLabel={`${label} amount`} cents={row.amount_cents} onChange={(cents) => onEdit({ amount_cents: cents })} />
      <input aria-label={`${label} due date`} type="date" value={row.due_date ?? ""} onChange={(event) => onEdit({ due_date: event.target.value || null })}
        className={inputClass} style={{ ...inputStyle, colorScheme: "dark" }} />
      <Button small kind="quiet" aria-label={`Remove ${label}`} onClick={onRemove} style={{ color: T.red }}>Remove</Button>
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
            <PaymentRow key={index} row={row} index={index}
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
