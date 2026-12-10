"use client";
// Contract settings: the photographer's name and email as every contract
// states them, how long a client has to sign, and the two email switches.
// Nothing here is prefilled by the app.

import { useEffect, useState } from "react";
import { T } from "@/app/admin/adminTheme";
import type { ContractSettings } from "@/lib/contracts/types";
import { errorMessage } from "../invoices/invoicesApi";
import { Button, Field, Panel, PanelTitle, TextField } from "../invoices/ui";
import { contractsApi } from "./contractsApi";
import { Switch } from "./ui";

const MAX_SIGN_DAYS = 365;

const wholeDays = (value: string) => Math.max(0, Math.min(MAX_SIGN_DAYS, Math.trunc(Number(value) || 0)));

function SettingsForm({ settings, set }: { settings: ContractSettings; set: (patch: Partial<ContractSettings>) => void }) {
  return (
    <div className="space-y-5">
      <Panel>
        <PanelTitle kicker="Written into every contract" title="Photographer" />
        <div className="grid gap-4 md:grid-cols-2">
          <TextField label="Photographer name" value={settings.photographer_name} onChange={(value) => set({ photographer_name: value })}
            hint="Fills [PHOTOGRAPHER_NAME] and supplies your automatic typed signature when the client signs." />
          <TextField label="Photographer email" type="email" value={settings.photographer_email} onChange={(value) => set({ photographer_email: value })}
            hint="Fills [PHOTOGRAPHER_EMAIL], and is recorded with your own signature." />
        </div>
      </Panel>
      <Panel>
        <PanelTitle kicker="Default for new contracts" title="Signing deadline" />
        <TextField label="Days a client has to sign" type="number" className="max-w-xs" value={String(settings.sign_within_days)}
          onChange={(value) => set({ sign_within_days: wholeDays(value) })} hint="0 means no deadline. You can change the sign-by date on each draft." />
      </Panel>
      <Panel>
        <PanelTitle kicker="Nothing is sent on a timer" title="Emails" />
        <div className="space-y-5">
          <Field label="Email the client a confirmation automatically when a contract is signed"
            hint="Controls the client confirmation. Your connected Gmail always receives a copy link when the client signs.">
            {(id) => <Switch id={id} checked={settings.confirmation_emails_enabled} onChange={(next) => set({ confirmation_emails_enabled: next })} onLabel="Confirmations on" offLabel="Confirmations off" />}
          </Field>
          <Field label="Allow signature reminder emails" hint="On or off, a reminder is only ever sent when you open it, review it and click Send.">
            {(id) => <Switch id={id} checked={settings.reminders_enabled} onChange={(next) => set({ reminders_enabled: next })} onLabel="Reminders allowed" offLabel="Reminders off" />}
          </Field>
        </div>
      </Panel>
    </div>
  );
}

export function ContractSettingsPanel({ onBack, backLabel, showToast }: { onBack: () => void; backLabel: string; showToast: (msg: string, ok?: boolean) => void }) {
  const [settings, setSettings] = useState<ContractSettings | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    contractsApi.settings().then((result) => setSettings(result.settings)).catch((failure) => showToast(errorMessage(failure), false));
  }, [showToast]);

  async function save() {
    if (!settings) return;
    setBusy(true);
    try {
      setSettings((await contractsApi.saveSettings(settings)).settings);
      showToast("Contract settings saved ✓");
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
          <button type="button" onClick={onBack} className="text-xs font-semibold" style={{ color: T.inkSoft }}>← {backLabel}</button>
          <h2 className="text-3xl" style={{ color: T.ink, fontFamily: T.display }}>Contract settings</h2>
        </div>
        <Button kind="primary" disabled={!settings || busy} onClick={save}>{busy ? "Saving…" : "Save settings"}</Button>
      </div>
      {settings ? <SettingsForm settings={settings} set={(patch) => setSettings({ ...settings, ...patch })} /> : <p className="text-sm" style={{ color: T.inkSoft }}>Loading settings…</p>}
    </div>
  );
}
