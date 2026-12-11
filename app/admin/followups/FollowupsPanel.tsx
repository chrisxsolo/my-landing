"use client";
import { C } from "@/lib/colors";
import { FOLLOWUP_LABELS, type FollowupPreview } from "@/lib/followups/types";
import PolicyCard from "./PolicyCard";
import { useFollowups } from "./useFollowups";
function Preview({ data }: { data: FollowupPreview }) {
  const ready = data.candidates.filter(item => item.nextAt && !item.problems.length && Date.parse(item.nextAt) <= Date.parse(data.checkedAt) && data.policies.some(policy => policy.kind === item.kind && policy.enabled));
  const next = data.candidates.filter(item => item.nextAt && !item.problems.length && data.policies.some(policy => policy.kind === item.kind && policy.enabled)).map(item => item.nextAt!).sort()[0];
  return <section className="space-y-3">
    <h2 className="text-xl font-semibold">Schedule preview</h2>
    <p className="text-sm">{ready.length} eligible now · {data.candidates.length} enrolled items checked{next ? ` · Next eligible: ${new Date(next).toLocaleString()}` : ""}. Checks run daily; eligibility times are earliest send times.</p>
    {data.truncated && <p className="text-sm">Preview shows the first 100 enrolled items. The worker checks the full queue.</p>}
    {data.candidates.length === 0 && <p className="text-sm" style={{ color: C.muted }}>No enrolled items yet. Enable a schedule, then send new documents or create new galleries.</p>}
    <ul className="space-y-2">{data.candidates.map(item => <li key={`${item.kind}-${item.id}`} className="rounded border p-3 text-sm" style={{ borderColor: C.warmEdge }}>
      <strong>{item.label}</strong> · {FOLLOWUP_LABELS[item.kind]}<p style={{ color: C.muted }}>{item.problems.join(" ") || (item.nextAt ? `Next eligible ${new Date(item.nextAt).toLocaleString()}` : "Reminder limit reached or delivery held for review.")}</p>
    </li>)}</ul>
  </section>;
}
function Outcomes({ data }: { data: FollowupPreview }) {
  return <section className="space-y-3"><h2 className="text-xl font-semibold">Recent outcomes</h2>
    <p className="text-sm" style={{ color: C.muted }}>An unconfirmed delivery stays held. Check Gmail Sent before manually sending another reminder.</p>
    {!data.runs.length && <p className="text-sm">No scheduled delivery attempts yet.</p>}
    <ul className="space-y-2">{data.runs.map(run => <li key={run.id} className="rounded border p-3 text-sm" style={{ borderColor: C.warmEdge }}>
      <strong>{FOLLOWUP_LABELS[run.kind]} · {run.status === "claimed" ? "Delivery unconfirmed" : run.status}</strong> · {new Date(run.claimed_at).toLocaleString()}
      <p>{run.outcome ?? "A send was reserved. It will not be retried automatically."}</p>
      <a className="underline" href={run.kind === "gallery_expiring" ? `/admin/galleries/${run.entity_id}` : run.kind === "invoice_due" ? `/admin?tab=invoices&invoice=${run.entity_id}` : `/admin?tab=contracts&contract=${run.entity_id}`}>Review item</a>
    </li>)}</ul></section>;
}
export default function FollowupsPanel() {
  const { data, busy, toast, refresh, save } = useFollowups();
  return <div className="space-y-6" style={{ color: C.ink }}>
    <header><h1 className="text-3xl font-semibold">Client follow-ups</h1><p className="mt-2 text-sm" style={{ color: C.muted }}>Choose when Gmail reminders are sent. Signing, recorded payments, pending payment reports, submitted selections, and client download actions stop reminders as applicable. Practice items are always excluded.</p></header>
    <button disabled={busy} onClick={() => void refresh()} className="rounded border px-4 py-2 text-sm disabled:opacity-50" style={{ borderColor: C.warmEdge }}>{busy ? "Checking…" : "Refresh preview"}</button>
    {toast && <p role={toast.ok ? "status" : "alert"} className="rounded p-3 text-sm" style={{ color: toast.ok ? C.success : C.danger, background: C.white }}>{toast.message}</p>}
    {!data && <p>{busy ? "Loading schedules…" : "Schedules are unavailable. Refresh to retry."}</p>}
    {data?.policies.map(policy => <PolicyCard key={`${policy.kind}-${policy.updated_at}`} policy={policy} busy={busy} save={save} />)}
    {data && <><Preview data={data} /><Outcomes data={data} /></>}
  </div>;
}
