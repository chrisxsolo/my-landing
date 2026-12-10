"use client";
// What a draft contract lets the photographer type: who signs it and by
// when, the value of each field the wording uses, and, tucked away, the
// wording of this one contract.

import { T } from "@/app/admin/adminTheme";
import { MAX_CONTRACT_BODY_CHARS, MAX_VARIABLE_CHARS } from "@/lib/contracts/constants";
import type { ContractFieldDef } from "@/lib/contracts/variables";
import { formatCents } from "@/lib/invoices/money";
import { DeadlineField } from "../invoices/DeadlineField";
import { Button, Field, inputClass, inputStyle, Notice, TextField } from "../invoices/ui";
import type { ContractDetailResponse } from "./contractsApi";
import { editableFields, type ContractForm } from "./editorState";
import { CheckboxField } from "./ui";

interface PartiesProps {
  form: ContractForm;
  set: (patch: Partial<ContractForm>) => void;
  photographerName: string;
  invoice: ContractDetailResponse["invoice"];
  onOpenSettings: () => void;
  /** A practice contract: its client is the practice client at the practice inbox, and the server keeps it that way. */
  locked?: boolean;
}

function LinkedInvoice({ form, set, invoice }: Pick<PartiesProps, "form" | "set" | "invoice">) {
  if (!invoice) return null;
  if (form.invoice_id === null) return <p className="text-xs" style={{ color: T.amber }}>Invoice #{invoice.invoice_number} will be unlinked when you save.</p>;
  return (
    <p className="flex flex-wrap items-center gap-2 text-xs" style={{ color: T.inkSoft }}>
      Linked to invoice #{invoice.invoice_number}, which totals {formatCents(invoice.total_cents)}. The contract&apos;s total fee has to agree with it.
      <Button small kind="quiet" onClick={() => set({ invoice_id: null })}>Unlink the invoice</Button>
    </p>
  );
}

export function PartiesFields({ form, set, photographerName, invoice, onOpenSettings, locked = false }: PartiesProps) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <TextField label="Client name" value={form.client_name} onChange={(value) => set({ client_name: value })} readOnly={locked}
          hint={locked ? "The practice client. It cannot be changed." : "As it should read in the contract."} />
        <TextField label="Client email" type="email" value={form.client_email} onChange={(value) => set({ client_email: value })} readOnly={locked}
          hint={locked ? "Your connected Gmail. Practice emails go here and nowhere else." : "The private signing link is sent here."} />
        <DeadlineField label="Sign by" value={form.sign_by} onChange={(value) => set({ sign_by: value })} hint="Optional. After this date the client can no longer sign." />
      </div>
      <CheckboxField label="Automatically add photographer signature" checked={form.countersign_required} onChange={(next) => set({ countersign_required: next })}
        hint="When ticked, your saved photographer name is applied as your signature automatically when the client signs." />
      <p className="flex flex-wrap items-center gap-2 text-xs" style={{ color: T.inkSoft }}>
        Your name and email in this contract come from Contract settings{photographerName ? ` (currently ${photographerName})` : ""}.
        <Button small kind="quiet" onClick={onOpenSettings}>Open Contract settings</Button>
      </p>
      <LinkedInvoice form={form} set={set} invoice={invoice} />
    </div>
  );
}

function VariableField({ field, value, onChange }: { field: ContractFieldDef; value: string; onChange: (value: string) => void }) {
  const label = `${field.label} [${field.key}]`;
  if (!field.multiline) return <TextField label={label} hint={field.hint} value={value} onChange={onChange} />;
  return (
    <Field label={label} hint={field.hint} className="md:col-span-2">
      {(id) => <textarea id={id} rows={4} maxLength={MAX_VARIABLE_CHARS} value={value} onChange={(event) => onChange(event.target.value)} className={inputClass} style={inputStyle} />}
    </Field>
  );
}

export function BookingFields({ form, fields, setVariable }: { form: ContractForm; fields: readonly ContractFieldDef[]; setVariable: (key: string, value: string) => void }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {editableFields(fields).map((field) => (
        <VariableField key={field.key} field={field} value={form.variables[field.key] ?? ""} onChange={(value) => setVariable(field.key, value)} />
      ))}
    </div>
  );
}

export function WordingEditor({ form, set }: { form: ContractForm; set: (patch: Partial<ContractForm>) => void }) {
  return (
    <details>
      <summary className="cursor-pointer text-sm font-semibold" style={{ color: T.ink }}>Edit wording for this contract only</summary>
      <div className="mt-4 space-y-3">
        <Notice tone="amber">Changing the wording here changes this one contract, not the template it came from. Fields are written in capitals inside square brackets, like [SESSION_DATE].</Notice>
        <Field label="Contract wording" hint="The first line is the title. A line like “1. Services” is a heading, “1.1 …” a clause and “* …” a bullet.">
          {(id) => (
            <textarea id={id} rows={24} maxLength={MAX_CONTRACT_BODY_CHARS} spellCheck value={form.body} onChange={(event) => set({ body: event.target.value })}
              className={inputClass} style={{ ...inputStyle, fontFamily: T.mono, fontSize: 13, lineHeight: 1.6 }} />
          )}
        </Field>
      </div>
    </details>
  );
}
