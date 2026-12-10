"use client";

import { useEffect, useState, type ReactNode } from "react";
import { C } from "@/lib/colors";
import { computeInvoiceTotals, formatCents } from "@/lib/invoices/money";
import styles from "./invoiceWorkspace.module.css";
import { invoicesApi } from "./invoicesApi";
import type { InvoiceSettings } from "@/lib/invoices/types";
import { T } from "./editorTheme";
import { NEW_LINES } from "./editorState";
import type { EditorForm } from "./editorState";
import { ClientFields, SessionFields } from "./InvoiceFieldsForm";
import { InvoiceItemsEditor } from "./InvoiceItemsEditor";
import { InvoiceScheduleEditor } from "./InvoiceScheduleEditor";
import { DeadlineField } from "./DeadlineField";
import { Button, DateField, Field, inputClass, inputStyle, TextField } from "./ui";
import type { InvoiceEditorState } from "./useInvoiceEditor";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className={styles.section}><h3>{title}</h3>{children}</section>;
}

function BillTo({ editor, form, practice }: SectionProps) {
  const [editing, setEditing] = useState(!form.fields.client_name);
  const { client_name: name, client_email: email } = form.fields;
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("");
  return <Section title="Bill to">
    <div className="flex items-center gap-3">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full font-semibold" style={{ background: C.invoiceEditor.avatar }}>{initials || "+"}</span>
      <div className="min-w-0"><p className="text-lg">{name || "Add client"}</p><p className="break-all text-base" style={{ color: C.document.inkFaint }}>{email}</p></div>
      <Button kind="quiet" onClick={() => setEditing(!editing)} aria-expanded={editing} aria-label="Edit billed client">···</Button>
    </div>
    {editing && <ClientFields fields={form.fields} set={editor.setFields} locked={practice} />}
  </Section>;
}

function ItemTotals({ editor, form }: SectionProps) {
  const totals = computeInvoiceTotals(form.items, form.fields.tax_rate_bps);
  const [taxOpen, setTaxOpen] = useState(form.fields.tax_rate_bps > 0);
  return <div className={`${styles.half} ml-auto space-y-6 pt-0 text-base`}>
    <div className="flex justify-between"><span>Subtotal</span><span>{formatCents(totals.subtotalCents)}</span></div>
    {!!totals.discountCents && <div className="flex justify-between"><span>Discount</span><span>−{formatCents(totals.discountCents)}</span></div>}
    <div className="text-right"><Button kind="quiet" style={{ color: T.amber }} onClick={() => editor.setItems([...form.items, NEW_LINES.discount])}>Add discount</Button></div>
    {taxOpen ? <TextField label="Tax rate (%)" type="number" value={String(form.fields.tax_rate_bps / 100)} onChange={value => editor.setFields({ tax_rate_bps: Math.max(0, Math.min(2500, Math.round((Number(value) || 0) * 100))) })} />
      : <div className="text-right"><Button kind="quiet" onClick={() => setTaxOpen(true)} style={{ color: T.amber }}>Add tax</Button></div>}
    {!!totals.taxCents && <div className="flex justify-between"><span>Tax</span><span>{formatCents(totals.taxCents)}</span></div>}
    <div className="flex justify-between border-t pt-6 text-base font-semibold" style={{ borderColor: C.document.border }}><span>Total</span><span>{formatCents(totals.totalCents)}</span></div>
  </div>;
}

interface SectionProps { editor: InvoiceEditorState; form: EditorForm; practice?: boolean }

export function InvoiceFormSections({ editor, form, practice }: SectionProps) {
  return <div>
    <BillTo editor={editor} form={form} practice={practice} />
    <Section title="Items">
      <InvoiceItemsEditor items={form.items} serviceKey={form.fields.service_key} onChange={editor.setItems} />
      <ItemTotals editor={editor} form={form} />
    </Section>
    <div className={`${styles.half} mb-20`}><Field label="Notes">{id => <textarea id={id} rows={5} value={form.fields.notes} onChange={event => editor.setFields({ notes: event.target.value })} className={`${inputClass} leading-relaxed`} style={inputStyle} />}</Field></div>
    <Section title="Due date">
      <DeadlineField calendar className={styles.half} label="Final Payment Due" value={form.fields.due_date} onChange={value => editor.setFields({ due_date: value })} />
      <div className="pt-16"><InvoiceScheduleEditor form={form} onChange={editor.setSchedule} onFinalDate={date => editor.setFields({ due_date: date })} /></div>
    </Section>
  </div>;
}

export function InvoiceAdvancedOptions({ editor, form, onOpenSettings }: SectionProps & { onOpenSettings: () => void }) {
  const [settings, setSettings] = useState<InvoiceSettings | null>(null);
  const [settingsError, setSettingsError] = useState(false);
  useEffect(() => { invoicesApi.settings().then(result => setSettings(result.settings)).catch(error => { console.error("[invoice editor] payment settings", error); setSettingsError(true); }); }, []);
  return <Section title="Advanced options">
    <div className="space-y-16">
      <div><h4 className="mb-2 text-sm font-semibold">Accepted payment methods</h4><div className="flex gap-7 pt-3">{settings ? ["venmo", "zelle"].map(method => <label key={method} className="flex items-center gap-3 !font-normal"><input type="checkbox" disabled checked={settings.accepted_methods.includes(method as "venmo" | "zelle")} className="h-5 w-5" style={{ accentColor: C.invoiceEditor.accent }} />{method === "venmo" ? "Venmo" : "Zelle"}</label>) : <span className="text-sm">{settingsError ? "Could not load payment methods. Open Payment settings to retry." : "Loading payment methods…"}</span>}</div><p className="mt-4 text-sm" style={{ color: T.inkFaint }}>You can manage your available methods in <button type="button" className="underline" onClick={onOpenSettings}>Settings &gt; Payments</button>.</p></div>
      <div><h4 className="mb-2 text-sm font-semibold">Currency</h4><div className={`${styles.half} border px-5 py-3 text-base`} style={{ borderColor: T.border }}>USD - US Dollars <span className="float-right">⌄</span></div></div>
      <div><h4 className="mb-2 text-sm font-semibold">Payment reminders</h4><button type="button" onClick={onOpenSettings} aria-label="Manage payment reminders" className="mt-5 flex items-center gap-3"><span className="flex h-7 w-12 items-center rounded-full p-1" style={{ background: editor.detail?.remindersEnabled ? C.invoiceEditor.accent : C.document.border }}><span className={`h-5 w-5 rounded-full ${editor.detail?.remindersEnabled ? "translate-x-5" : ""}`} style={{ background: C.white }} /></span>{editor.detail?.remindersEnabled ? "On" : "Off"}</button><p className="mt-5 text-sm" style={{ color: T.inkFaint }}>Review and send reminder drafts for due payments.</p></div>
    </div>
    <details className="mt-14"><summary className="cursor-pointer text-sm" style={{ color: T.inkSoft }}>Session details &amp; internal notes</summary><div className="mt-5 space-y-5">
    <SessionFields fields={form.fields} set={editor.setFields} />
    <DateField label="Issue date" value={form.fields.issue_date} onChange={value => { if (value) editor.setFields({ issue_date: value }); }} />
    <Field label="Internal note" hint="Only you see this.">{id => <textarea id={id} rows={2} value={form.fields.internal_notes} onChange={event => editor.setFields({ internal_notes: event.target.value })} className={inputClass} style={inputStyle} />}</Field>
    </div></details>
  </Section>;
}
