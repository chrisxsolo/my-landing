"use client";
import { useState } from "react";
import { C } from "@/lib/colors";
import { FOLLOWUP_LABELS, type FollowupPolicy, type PolicyInput } from "@/lib/followups/types";
export default function PolicyCard({ policy, busy, save }: { policy: FollowupPolicy; busy: boolean; save: (policy: PolicyInput) => Promise<void> }) {
  const [draft, setDraft] = useState<PolicyInput>({ kind: policy.kind, enabled: policy.enabled, delay_days: policy.delay_days, interval_days: policy.interval_days, max_sends: policy.max_sends });
  const timing = policy.kind === "unsigned_contract" ? "Days after sending" : policy.kind === "invoice_due" ? "Days before payment is due" : "Days before gallery expires";
  return <form className="rounded-xl border p-5 space-y-4" style={{ background: C.white, borderColor: C.warmEdge }} onSubmit={event => { event.preventDefault(); void save(draft); }}>
    <h2 className="text-xl font-semibold">{FOLLOWUP_LABELS[policy.kind]}</h2>
    <p className="text-sm" style={{ color: C.muted }}>{policy.enabled ? "Active · sends automatically" : "Paused · no scheduled emails"}</p>
    <div className="grid gap-3 sm:grid-cols-3">
      {([{ key: "delay_days", label: timing, min: 0, max: 30 }, { key: "interval_days", label: "Days between reminders", min: 1, max: 30 }, { key: "max_sends", label: "Maximum reminders per item", min: 1, max: 5 }] as const).map(field =>
        <label className="text-sm space-y-1" key={field.key}><span className="block">{field.label}</span><input className="w-full rounded border px-3 py-2" style={{ borderColor: C.warmEdge }} type="number" min={field.min} max={field.max} required value={draft[field.key]} onChange={event => setDraft({ ...draft, [field.key]: Number(event.target.value) })} /></label>)}
    </div>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.enabled} onChange={event => setDraft({ ...draft, enabled: event.target.checked })} />Enable automatic Gmail reminders</label>
    <p className="text-xs" style={{ color: C.muted }}>Each activation includes only {policy.kind === "gallery_expiring" ? "galleries created" : "documents sent"} afterward. Older items stay excluded. {policy.kind === "invoice_due" ? "Reminders continue after the due date until paid, reported as paid, or the limit is reached." : ""}</p>
    {policy.enabled_at && <p className="text-xs" style={{ color: C.muted }}>Current enrollment starts {new Date(policy.enabled_at).toLocaleString()}.</p>}
    <div className="flex gap-3"><button disabled={busy} className="rounded px-4 py-2 text-sm disabled:opacity-50" style={{ background: C.ink, color: C.white }}>Save schedule</button>
      {policy.enabled && <button type="button" disabled={busy} className="rounded border px-4 py-2 text-sm disabled:opacity-50" style={{ borderColor: C.warmEdge }} onClick={() => void save({ kind: policy.kind, enabled: false, delay_days: policy.delay_days, interval_days: policy.interval_days, max_sends: policy.max_sends })}>Pause now</button>}
    </div>
  </form>;
}
