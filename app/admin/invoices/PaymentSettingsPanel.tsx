"use client";
// Payment settings: who clients pay and how. Nothing here is prefilled by the
// app; every recipient, username and link is typed by the photographer.

import { useEffect, useState } from "react";
import { T } from "@/app/admin/adminTheme";
import type { ClientPaymentMethod } from "@/lib/invoices/constants";
import type { InvoiceSettings } from "@/lib/invoices/types";
import { errorMessage, invoicesApi } from "./invoicesApi";
import { Button, Field, inputClass, inputStyle, Notice, Panel, PanelTitle, TextField } from "./ui";

type TextKey = { [K in keyof InvoiceSettings]: InvoiceSettings[K] extends string ? K : never }[keyof InvoiceSettings];

const METHOD_LABELS: Record<ClientPaymentMethod, string> = { zelle: "Zelle", venmo: "Venmo" };

function MethodToggles({ accepted, onChange }: { accepted: ClientPaymentMethod[]; onChange: (next: ClientPaymentMethod[]) => void }) {
  const toggle = (method: ClientPaymentMethod) => onChange(accepted.includes(method) ? accepted.filter((entry) => entry !== method) : [...accepted, method]);
  return (
    <div className="flex gap-2">
      {(Object.keys(METHOD_LABELS) as ClientPaymentMethod[]).map((method) => (
        <button key={method} type="button" role="switch" aria-checked={accepted.includes(method)} onClick={() => toggle(method)}
          className="rounded-full px-4 py-1.5 text-sm font-semibold"
          style={accepted.includes(method) ? { background: T.greenBg, color: T.green, border: `1px solid ${T.greenBorder}` } : { background: T.inset, color: T.inkFaint, border: `1px solid ${T.border}` }}>
          {accepted.includes(method) ? "✓ " : ""}{METHOD_LABELS[method]}
        </button>
      ))}
    </div>
  );
}

function SettingsForm({ settings, set }: { settings: InvoiceSettings; set: (patch: Partial<InvoiceSettings>) => void }) {
  const text = (key: TextKey, label: string, hint?: string, placeholder?: string) => (
    <TextField label={label} hint={hint} placeholder={placeholder} value={settings[key]} onChange={(value) => set({ [key]: value })} />
  );
  return (
    <div className="space-y-5">
      <Panel>
        <PanelTitle kicker="Shown on every invoice" title="Studio" />
        <div className="grid gap-4 md:grid-cols-2">
          {text("business_name", "Business name")}
          {text("contact_email", "Contact email", "Clients are told to write here with questions.")}
          {text("contact_phone", "Contact phone")}
          {text("banner_image_url", "Banner image address", "Optional. An https address of a wide photo shown at the top of the invoice.")}
        </div>
      </Panel>
      <Panel>
        <PanelTitle kicker="Payments are made outside the CRM" title="How clients pay" />
        <div className="space-y-4">
          <Field label="Accepted methods" hint="A method is only offered once its details below are filled in.">{() => <MethodToggles accepted={settings.accepted_methods} onChange={(next) => set({ accepted_methods: next })} />}</Field>
          {text("recipient_name", "Recipient name", "The name the client's bank or Venmo will show, so they can check they are paying you.")}
          <div className="grid gap-4 md:grid-cols-2">
            {text("zelle_recipient", "Zelle email or phone")}
            {text("zelle_qr_url", "Zelle QR code image address", "Optional, https only.")}
            {text("venmo_username", "Venmo username", undefined, "@username")}
            {text("venmo_link", "Venmo payment link", "Optional. Must be a venmo.com address; otherwise your profile page is used.")}
            {text("venmo_qr_url", "Venmo QR code image address", "Optional, https only.")}
          </div>
          <Field label="Payment instructions" hint="Shown under the payment options.">
            {(id) => <textarea id={id} rows={3} value={settings.payment_instructions} onChange={(event) => set({ payment_instructions: event.target.value })} className={inputClass} style={inputStyle} />}
          </Field>
          {text("reference_instructions", "Payment reference", "{invoice} becomes the invoice number, e.g. “Include invoice {invoice} in your payment note.”")}
        </div>
      </Panel>
      <Panel>
        <PanelTitle kicker="Defaults for new invoices" title="Schedule, tax and reminders" />
        <div className="grid gap-4 md:grid-cols-3">
          <TextField label="Retainer due after (days)" type="number" value={String(settings.retainer_due_days)} onChange={(value) => set({ retainer_due_days: Math.max(0, Math.min(60, Math.trunc(Number(value) || 0))) })} />
          <TextField label="Tax rate (%)" type="number" hint="Leave at 0 unless you collect sales tax." value={String(settings.default_tax_rate_bps / 100)}
            onChange={(value) => set({ default_tax_rate_bps: Math.max(0, Math.min(2500, Math.round((Number(value) || 0) * 100))) })} />
          <Field label="Payment reminders" hint="Off: nothing is ever sent on a timer. Reminders are drafted for you to review and send by hand.">
            {() => (
              <button type="button" role="switch" aria-checked={settings.reminders_enabled} onClick={() => set({ reminders_enabled: !settings.reminders_enabled })}
                className="rounded-full px-4 py-1.5 text-sm font-semibold"
                style={settings.reminders_enabled ? { background: T.greenBg, color: T.green, border: `1px solid ${T.greenBorder}` } : { background: T.inset, color: T.inkFaint, border: `1px solid ${T.border}` }}>
                {settings.reminders_enabled ? "Reminder drafts on" : "Reminders off"}
              </button>
            )}
          </Field>
        </div>
      </Panel>
    </div>
  );
}

export function PaymentSettingsPanel({ onBack, showToast }: { onBack: () => void; showToast: (msg: string, ok?: boolean) => void }) {
  const [settings, setSettings] = useState<InvoiceSettings | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    invoicesApi.settings().then((result) => { setSettings(result.settings); setProblems(result.problems); }).catch((failure) => showToast(errorMessage(failure), false));
  }, [showToast]);

  async function save() {
    if (!settings) return;
    setBusy(true);
    try {
      const result = await invoicesApi.saveSettings(settings);
      setSettings(result.settings);
      setProblems(result.problems);
      showToast("Payment settings saved ✓");
    } catch (failure) {
      showToast(errorMessage(failure), false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <button type="button" onClick={onBack} className="text-xs font-semibold" style={{ color: T.inkSoft }}>← Invoices</button>
          <h2 className="text-3xl" style={{ color: T.ink, fontFamily: T.display }}>Payment settings</h2>
        </div>
        <Button kind="primary" disabled={!settings || busy} onClick={save}>{busy ? "Saving…" : "Save settings"}</Button>
      </div>
      {problems.map((problem) => <Notice key={problem} tone="amber">{problem}</Notice>)}
      {settings ? <SettingsForm settings={settings} set={(patch) => setSettings({ ...settings, ...patch })} /> : <p className="text-sm" style={{ color: T.inkSoft }}>Loading settings…</p>}
    </div>
  );
}
