"use client";

import { useState, type ReactNode } from "react";
import { C } from "@/lib/colors";
import { computeInvoiceTotals, formatCents } from "@/lib/invoices/money";
import type { EditorForm } from "./editorState";
import { ClientFields, SessionFields } from "./InvoiceFieldsForm";
import { InvoiceItemsEditor } from "./InvoiceItemsEditor";
import { InvoiceScheduleEditor } from "./InvoiceScheduleEditor";
import { DeadlineField } from "./DeadlineField";
import { Button, DateField, Field, inputClass, inputStyle, TextField } from "./ui";
import type { InvoiceEditorState } from "./useInvoiceEditor";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-6"><h3 className="text-2xl font-semibold tracking-tight">{title}</h3>{children}</section>;
}

function BillTo({ editor, form, practice }: SectionProps) {
  const [editing, setEditing] = useState(!form.fields.client_name);
  const { client_name: name, client_email: email } = form.fields;
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("");
  return <Section title="Bill to">
    <div className="flex items-center gap-4">
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full font-semibold" style={{ background: C.document.inset }}>{initials || "+"}</span>
      <div className="min-w-0"><p className="text-lg font-medium">{name || "Add client"}</p><p className="break-all text-sm" style={{ color: C.document.inkFaint }}>{email}</p></div>
      <Button kind="quiet" onClick={() => setEditing(!editing)} aria-expanded={editing}>Edit</Button>
    </div>
    {editing && <ClientFields fields={form.fields} set={editor.setFields} locked={practice} />}
    <details className="text-sm"><summary className="cursor-pointer py-2" style={{ color: C.document.inkSoft }}>Session details · {[form.fields.service_label, form.fields.session_date, form.fields.location].filter(Boolean).join(" · ") || "Add session details"}</summary>
      <div className="pt-4"><SessionFields fields={form.fields} set={editor.setFields} /></div>
    </details>
  </Section>;
}

function ItemTotals({ editor, form }: SectionProps) {
  const totals = computeInvoiceTotals(form.items, form.fields.tax_rate_bps);
  const [taxOpen, setTaxOpen] = useState(form.fields.tax_rate_bps > 0);
  return <div className="ml-auto w-full max-w-sm space-y-4 pt-4 text-sm">
    <div className="flex justify-between"><span>Subtotal</span><span>{formatCents(totals.subtotalCents)}</span></div>
    {!!totals.discountCents && <div className="flex justify-between"><span>Discount</span><span>−{formatCents(totals.discountCents)}</span></div>}
    {taxOpen ? <TextField label="Tax rate (%)" type="number" value={String(form.fields.tax_rate_bps / 100)} onChange={value => editor.setFields({ tax_rate_bps: Math.max(0, Math.min(2500, Math.round((Number(value) || 0) * 100))) })} />
      : <div className="text-right"><Button kind="quiet" onClick={() => setTaxOpen(true)} style={{ color: C.success }}>Add tax</Button></div>}
    {!!totals.taxCents && <div className="flex justify-between"><span>Tax</span><span>{formatCents(totals.taxCents)}</span></div>}
    <div className="flex justify-between border-t pt-6 text-lg font-semibold" style={{ borderColor: C.document.border }}><span>Total</span><span>{formatCents(totals.totalCents)}</span></div>
  </div>;
}

interface SectionProps { editor: InvoiceEditorState; form: EditorForm; practice?: boolean }

export function InvoiceFormSections({ editor, form, practice }: SectionProps) {
  return <div className="space-y-14 md:space-y-20">
    <BillTo editor={editor} form={form} practice={practice} />
    <Section title="Items">
      <InvoiceItemsEditor items={form.items} serviceKey={form.fields.service_key} onChange={editor.setItems} />
      <ItemTotals editor={editor} form={form} />
    </Section>
    <div className="max-w-xl"><Field label="Notes">{id => <textarea id={id} rows={5} value={form.fields.notes} onChange={event => editor.setFields({ notes: event.target.value })} className={`${inputClass} leading-relaxed`} style={inputStyle} />}</Field></div>
    <Section title="Due date">
      <DeadlineField className="max-w-xl" label="Final Payment Due" value={form.fields.due_date} onChange={value => editor.setFields({ due_date: value })} hint="Defaults to the session date. You can change it here." />
      <div className="pt-6"><InvoiceScheduleEditor form={form} onChange={editor.setSchedule} onFinalDate={date => editor.setFields({ due_date: date })} /></div>
    </Section>
  </div>;
}

export function InvoiceAdvancedOptions({ editor, form, onOpenSettings }: SectionProps & { onOpenSettings: () => void }) {
  return <Section title="Advanced options">
    <div className="grid gap-8 md:grid-cols-2">
      <div><h4 className="mb-2 text-sm font-semibold">Accepted payment methods</h4><p className="mb-2 text-sm" style={{ color: C.document.inkFaint }}>Use your studio’s configured Venmo and Zelle payment details.</p><Button onClick={onOpenSettings}>Payment settings</Button></div>
      <div><h4 className="mb-2 text-sm font-semibold">Currency</h4><p className="text-sm">USD — US Dollars</p></div>
      <DateField label="Issue date" value={form.fields.issue_date} onChange={value => { if (value) editor.setFields({ issue_date: value }); }} />
      <div><h4 className="mb-2 text-sm font-semibold">Payment reminders</h4><p className="text-sm" style={{ color: C.document.inkFaint }}>{editor.detail?.remindersEnabled ? "Reminder drafts enabled. Review and send from Actions." : "Off. Manage reminder drafts in Payment settings."}</p></div>
    </div>
    <Field label="Internal note" hint="Only you see this.">{id => <textarea id={id} rows={2} value={form.fields.internal_notes} onChange={event => editor.setFields({ internal_notes: event.target.value })} className={inputClass} style={inputStyle} />}</Field>
  </Section>;
}
