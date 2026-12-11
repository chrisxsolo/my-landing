"use client";
// Who the invoice is for and which session it covers.

import { INVOICE_SERVICE_LABELS } from "@/lib/invoices/rateCard";
import type { InvoiceFieldsInput } from "@/lib/invoices/types";
import { DeadlineField } from "./DeadlineField";
import { DateField, Field, inputClass, inputStyle, TextField } from "./ui";

interface Props {
  fields: InvoiceFieldsInput;
  set: (patch: Partial<InvoiceFieldsInput>) => void;
}

/** `locked` is a practice invoice: its client is the practice client at the practice inbox, and the server keeps it that way. */
export function ClientFields({ fields, set, locked = false }: Props & { locked?: boolean }) {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <TextField label="Client name" value={fields.client_name} onChange={(value) => set({ client_name: value })} readOnly={locked} hint={locked ? "The practice client. It cannot be changed." : undefined} />
      <TextField label="Client email" type="email" value={fields.client_email} onChange={(value) => set({ client_email: value })} readOnly={locked}
        hint={locked ? "Your connected Gmail. Practice emails go here and nowhere else." : "Changing the recipient after sending replaces the private links. Resend the invoice to the new address."} />
      <TextField label="Phone" value={fields.client_phone} onChange={(value) => set({ client_phone: value })} />
    </div>
  );
}

export function SessionFields({ fields, set }: Props) {
  const service = (key: string) => set({ service_key: key, service_label: key in INVOICE_SERVICE_LABELS ? INVOICE_SERVICE_LABELS[key as keyof typeof INVOICE_SERVICE_LABELS] : fields.service_label });
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Field label="Service">
        {(id) => (
          <select id={id} value={fields.service_key} onChange={(event) => service(event.target.value)} className={inputClass} style={{ ...inputStyle, colorScheme: "var(--invoice-color-scheme, light)" }}>
            <option value="">Other</option>
            {Object.entries(INVOICE_SERVICE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        )}
      </Field>
      <TextField label="Service as shown to the client" value={fields.service_label} onChange={(value) => set({ service_label: value })} />
      <DateField label="Session date" value={fields.session_date} onChange={(value) => set({ session_date: value })} />
      <TextField label="Session time" value={fields.session_time} placeholder="e.g. 5:30 PM" onChange={(value) => set({ session_time: value })} />
      <TextField label="Location" value={fields.location} onChange={(value) => set({ location: value })} className="md:col-span-2" />
      <TextField label="City" value={fields.city} onChange={(value) => set({ city: value })} />
      <TextField label="County" value={fields.county} onChange={(value) => set({ county: value })} />
    </div>
  );
}

export function InvoiceDatesAndNotes({ fields, set }: Props) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <DateField label="Issue date" value={fields.issue_date} onChange={(value) => { if (value) set({ issue_date: value }); }} />
        <DeadlineField label="Final due date" value={fields.due_date} onChange={(value) => set({ due_date: value })} hint="Each scheduled payment has its own due date." />
        <TextField label="Tax rate (%)" type="number" value={String(fields.tax_rate_bps / 100)}
          onChange={(value) => set({ tax_rate_bps: Math.max(0, Math.min(2500, Math.round((Number(value) || 0) * 100))) })} />
      </div>
      <Field label="Note to the client" hint="Shown on the invoice.">
        {(id) => <textarea id={id} rows={3} value={fields.notes} onChange={(event) => set({ notes: event.target.value })} className={inputClass} style={inputStyle} />}
      </Field>
      <Field label="Internal note" hint="Only you see this. It is never shown to the client, in the PDF or in an email.">
        {(id) => <textarea id={id} rows={2} value={fields.internal_notes} onChange={(event) => set({ internal_notes: event.target.value })} className={inputClass} style={inputStyle} />}
      </Field>
    </div>
  );
}
