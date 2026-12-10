"use client";
// One contract template: its name, the services it is used for, its wording
// with [FIELD] markers, and every earlier wording. Saving makes the next
// version; contracts already created keep the wording they were made with.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { T } from "@/app/admin/adminTheme";
import { MAX_CONTRACT_BODY_CHARS } from "@/lib/contracts/constants";
import { fieldsIn } from "@/lib/contracts/template";
import type { ContractTemplateInput, ContractTemplateRow, ContractTemplateVersionRow } from "@/lib/contracts/types";
import type { ContractFieldDef } from "@/lib/contracts/variables";
import { INVOICE_SERVICE_LABELS } from "@/lib/invoices/rateCard";
import { errorMessage } from "../invoices/invoicesApi";
import { Button, Field, inputClass, inputStyle, Notice, Panel, PanelTitle, TextField } from "../invoices/ui";
import { contractsApi, hasCode, TEMPLATE_CONFLICT, type TemplateDetailResponse } from "./contractsApi";
import { CheckboxField, dateTime } from "./ui";

const EMPTY: ContractTemplateInput = { name: "", service_keys: [], body: "", countersign_required: true };
const SERVICES = Object.entries(INVOICE_SERVICE_LABELS);
const wordingStyle = { ...inputStyle, fontFamily: T.mono, fontSize: 13, lineHeight: 1.6 } as const;

const inputOf = ({ name, service_keys, body, countersign_required }: ContractTemplateRow): ContractTemplateInput => ({ name, service_keys, body, countersign_required });
const differ = (a: ContractTemplateInput, b: ContractTemplateInput) => JSON.stringify(a) !== JSON.stringify(b);

/** "Graduation photography, Family photography", or "Any service" when none is named. */
export function serviceNames(keys: readonly string[]): string {
  if (!keys.length) return "Any service";
  return keys.map((key) => (key in INVOICE_SERVICE_LABELS ? INVOICE_SERVICE_LABELS[key as keyof typeof INVOICE_SERVICE_LABELS] : key)).join(", ");
}

interface Props {
  /** Null for a template that has not been saved yet. */
  id: string | null;
  fields: readonly ContractFieldDef[];
  showToast: (msg: string, ok?: boolean) => void;
  onBack: () => void;
  onCreated: (id: string) => void;
}

function ServiceBoxes({ selected, onChange }: { selected: string[]; onChange: (next: string[]) => void }) {
  const toggle = (key: string, on: boolean) => onChange(on ? [...selected, key] : selected.filter((entry) => entry !== key));
  return (
    <fieldset>
      <legend className="mb-1 text-[11px] font-bold uppercase tracking-[0.1em]" style={{ color: T.inkFaint }}>Used for</legend>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {SERVICES.map(([key, label]) => <CheckboxField key={key} label={label} checked={selected.includes(key)} onChange={(on) => toggle(key, on)} />)}
      </div>
      <p className="mt-2 text-xs" style={{ color: T.inkFaint }}>None ticked means any service: it is used when no other template names the booking&apos;s service.</p>
    </fieldset>
  );
}

function FieldReference({ fields, onInsert }: { fields: readonly ContractFieldDef[]; onInsert: (key: string) => void }) {
  return (
    <div>
      <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em]" style={{ color: T.inkFaint }}>Fields you can use. Click one to insert it where the cursor is.</p>
      <ul className="flex flex-wrap gap-1.5">
        {fields.map((field) => (
          <li key={field.key}>
            <button type="button" onClick={() => onInsert(field.key)} title={field.hint} className="rounded-lg px-2 py-1 text-left text-xs"
              style={{ background: T.inset, border: `1px solid ${T.border}`, color: T.inkSoft }}>
              {field.label} <span style={{ color: T.amber, fontFamily: T.mono }}>[{field.key}]</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Wording({ body, fields, onChange }: { body: string; fields: readonly ContractFieldDef[]; onChange: (body: string) => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const unknown = useMemo(() => fieldsIn(body).filter((key) => !fields.some((field) => field.key === key)), [body, fields]);
  const insert = (key: string) => {
    const element = area.current;
    const start = element?.selectionStart ?? body.length;
    const marker = `[${key}]`;
    onChange(`${body.slice(0, start)}${marker}${body.slice(element?.selectionEnd ?? body.length)}`);
    // After React has written the new text, put the cursor just past the marker.
    requestAnimationFrame(() => { element?.focus(); element?.setSelectionRange(start + marker.length, start + marker.length); });
  };
  return (
    <div className="space-y-4">
      <Field label="Wording" hint="The first line is the title. A line like “1. Services” is a heading, “1.1 …” a clause and “* …” a bullet.">
        {(id) => <textarea id={id} ref={area} rows={28} maxLength={MAX_CONTRACT_BODY_CHARS} value={body} onChange={(event) => onChange(event.target.value)} className={inputClass} style={wordingStyle} />}
      </Field>
      {unknown.length > 0 && (
        <Notice tone="amber">
          Not a field this system fills: <span style={{ fontFamily: T.mono }}>{unknown.map((key) => `[${key}]`).join(", ")}</span>. A contract with one of these cannot be sent until it is replaced with a field from the list or with plain words.
        </Notice>
      )}
      <FieldReference fields={fields} onInsert={insert} />
    </div>
  );
}

function VersionHistory({ versions }: { versions: ContractTemplateVersionRow[] }) {
  return (
    <Panel>
      <PanelTitle kicker="Earlier wordings, kept as they were" title="Version history" />
      {!versions.length && <p className="text-sm" style={{ color: T.inkSoft }}>No earlier versions yet.</p>}
      {versions.map((version) => (
        <details key={version.version} className="py-2" style={{ borderTop: `1px solid ${T.rowBorder}` }}>
          <summary className="cursor-pointer text-sm" style={{ color: T.ink }}>
            Version {version.version} <span style={{ color: T.inkSoft }}>· {version.name} · {serviceNames(version.service_keys)} · saved {dateTime(version.saved_at)}</span>
          </summary>
          <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg p-3 text-xs" style={{ background: T.inset, color: T.inkSoft, fontFamily: T.mono }}>{version.body}</pre>
        </details>
      ))}
    </Panel>
  );
}

interface TemplateState {
  loaded: TemplateDetailResponse | null;
  form: ContractTemplateInput | null;
  dirty: boolean;
  busy: boolean;
  /** True once a save was refused because the template changed somewhere else. */
  conflict: boolean;
  set: (patch: Partial<ContractTemplateInput>) => void;
  save: () => Promise<void>;
  load: () => Promise<void>;
}

function useTemplate({ id, showToast, onCreated }: Pick<Props, "id" | "showToast" | "onCreated">): TemplateState {
  const [loaded, setLoaded] = useState<TemplateDetailResponse | null>(null);
  const [form, setForm] = useState<ContractTemplateInput | null>(id ? null : EMPTY);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const next = await contractsApi.template(id);
      setLoaded(next);
      setForm(inputOf(next.template));
      setConflict(false);
    } catch (failure) {
      showToast(errorMessage(failure), false);
    }
  }, [id, showToast]);
  useEffect(() => { void load(); }, [load]);

  async function save() {
    if (!form) return;
    setBusy(true);
    try {
      if (id && loaded) {
        const { template } = await contractsApi.updateTemplate(id, loaded.template.version, form);
        await load();
        showToast(`Template saved ✓ It is now version ${template.version}.`);
      } else {
        onCreated((await contractsApi.createTemplate(form)).template.id);
      }
    } catch (failure) {
      if (hasCode(failure, TEMPLATE_CONFLICT)) setConflict(true);
      showToast(errorMessage(failure), false);
    } finally {
      setBusy(false);
    }
  }

  const dirty = !!form && differ(form, loaded ? inputOf(loaded.template) : EMPTY);
  return { loaded, form, dirty, busy, conflict, load, save, set: (patch) => setForm((current) => (current ? { ...current, ...patch } : current)) };
}

function Header({ state, form, onBack }: { state: TemplateState; form: ContractTemplateInput; onBack: () => void }) {
  const { loaded, dirty, busy } = state;
  const back = () => { if (!dirty || window.confirm("Leave without saving your changes?")) onBack(); };
  const standing = [loaded ? `Version ${loaded.template.version}` : "Not saved yet", loaded?.template.archived_at && "archived", dirty && "unsaved changes"];
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <button type="button" onClick={back} className="text-xs font-semibold" style={{ color: T.inkSoft }}>← Templates</button>
        <h2 className="text-3xl" style={{ color: T.ink, fontFamily: T.display }}>{loaded ? loaded.template.name : "New template"}</h2>
        <p className="text-sm" style={{ color: T.inkSoft }}>{standing.filter(Boolean).join(" · ")}</p>
      </div>
      <div className="flex flex-col items-end gap-1">
        <Button kind="primary" disabled={busy || !dirty || !form.name.trim() || !form.body.trim()} onClick={() => void state.save()}>
          {busy ? "Saving…" : loaded ? "Save as a new version" : "Create template"}
        </Button>
        <p className="text-xs" style={{ color: T.inkFaint }}>Saving never changes contracts already created from this template.</p>
      </div>
    </div>
  );
}

export function TemplateEditor({ id, fields, showToast, onBack, onCreated }: Props) {
  const state = useTemplate({ id, showToast, onCreated });
  const { loaded, form, set } = state;
  if (!form) return <p className="py-10 text-center text-sm" style={{ color: T.inkSoft }}>Loading template…</p>;
  return (
    <div className="space-y-5">
      <Header state={state} form={form} onBack={onBack} />
      {state.conflict && (
        <Notice tone="red">
          This template was changed somewhere else, so nothing was saved. Reloading shows it as it is now and drops anything typed here.
          <Button small className="ml-2" onClick={() => void state.load()}>Reload template</Button>
        </Notice>
      )}
      <fieldset disabled={state.busy} className="space-y-5">
        <Panel>
          <PanelTitle kicker="When it is used" title="Template" />
          <div className="space-y-4">
            <TextField label="Name" value={form.name} onChange={(name) => set({ name })} className="max-w-md" />
            <ServiceBoxes selected={form.service_keys} onChange={(service_keys) => set({ service_keys })} />
            <CheckboxField label="Automatically add photographer signature" checked={form.countersign_required} onChange={(countersign_required) => set({ countersign_required })}
              hint="Your saved photographer name is signed automatically when the client signs. This default can be changed on each draft." />
          </div>
        </Panel>
        <Panel>
          <PanelTitle kicker="Your own words, with fields in [CAPITALS]" title="Wording" />
          <Wording body={form.body} fields={fields} onChange={(body) => set({ body })} />
        </Panel>
      </fieldset>
      {loaded && <VersionHistory versions={loaded.versions} />}
    </div>
  );
}
