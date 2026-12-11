"use client";
import { useRef, useState } from "react";
import { T } from "../invoices/editorTheme";
import { isRecentReminder, MAX_REMINDER_BATCH, RECENT_REMINDER_DAYS, type ReminderDocumentType, type ReminderPreview } from "@/lib/admin/reminderTypes";
import { Button, Dialog } from "../invoices/ui";
import type { BulkSelection } from "./useBulkSelection";

async function request<T>(body: unknown): Promise<T> {
  const response = await fetch("/api/admin/document-reminders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Reminder request failed.");
  return result as T;
}
type Review = ReminderPreview;
interface Props<Row extends { id: string }> {
  type: ReminderDocumentType; selection: BulkSelection<Row>; eligible: (row: Row) => boolean;
  onChanged: () => void; showToast: (message: string, ok?: boolean) => void;
}
export function ReminderReview<Row extends { id: string }>({ type, selection, eligible, onChanged, showToast }: Props<Row>) {
  const [previews, setPreviews] = useState<Review[] | null>(null);
  const [includeRecent, setIncludeRecent] = useState(false);
  const [results, setResults] = useState<string[]>([]);
  const running = useRef(false);
  const candidates = selection.selected.filter(eligible);
  const ready = previews?.filter(preview => !preview.problems.length && (includeRecent || !isRecentReminder(preview.lastSentAt))) ?? [];
  async function preview() {
    if (running.current) return;
    running.current = true; selection.setBusy(true); setResults([]); setIncludeRecent(false);
    try {
      const result = await request<{ previews: ReminderPreview[] }>({ action: "preview", type, ids: candidates.map(row => row.id) });
      setPreviews(result.previews);
    } catch (error) { console.error("[bulk reminders] preview failed", error); showToast(error instanceof Error ? error.message : "Preview failed.", false); }
    finally { running.current = false; selection.setBusy(false); }
  }
  async function send() {
    if (running.current) return;
    running.current = true; selection.setBusy(true);
    const sent: string[] = []; const outcomes: string[] = [];
    for (const item of ready) {
      try {
        const result = await request<{ outcome: string }>({ action: "send", type, id: item.id, reviewHash: item.reviewHash, includeRecent });
        if (!["sent", "already_sent"].includes(result.outcome)) throw new Error("Review a fresh preview before resending.");
        sent.push(item.id); outcomes.push(`${item.label}: ${result.outcome === "sent" ? "sent" : "already sent"} to ${item.to}`);
      } catch (error) { console.error("[bulk reminders] send failed", error); outcomes.push(`${item.label}: ${error instanceof Error ? error.message : "Failed. Check Gmail Sent before retrying."}`); }
      setResults([...outcomes]);
    }
    selection.remove(sent); setPreviews(null); selection.setBusy(false); running.current = false;
    showToast(`${sent.length} of ${ready.length} reminders sent. Review the results before retrying.`, sent.length === ready.length); onChanged();
  }
  return <div className="px-4 pb-3">
    {!!selection.selected.length && <Button small disabled={selection.busy || !candidates.length || candidates.length > MAX_REMINDER_BATCH} onClick={() => void preview()}>Review reminders ({candidates.length})</Button>}
    {candidates.length > MAX_REMINDER_BATCH && <p className="text-xs">Select up to {MAX_REMINDER_BATCH} reminders at a time.</p>}
    {!!results.length && <ul role="status" className="mt-2 space-y-1 text-sm">{results.map(result => <li key={result}>{result}</li>)}</ul>}
    {previews && <Dialog wide title="Review reminders before sending" onClose={() => { if (!running.current) setPreviews(null); }}>
      <p className="text-sm">Each recipient receives only their own document. Reminders sent within {RECENT_REMINDER_DAYS} days are excluded by default. Eligibility and the exact message are checked again before each send.</p>
      <label className="my-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={includeRecent} disabled={selection.busy} onChange={event => setIncludeRecent(event.target.checked)} />Include recent reminders deliberately</label>
      <div className="max-h-[55vh] space-y-4 overflow-auto">
        {previews.map(item => <article key={item.id} className="rounded-lg border p-3">
          <p className="font-semibold">{item.label} · To: {item.to}</p>
          <p className="text-sm">Subject: {item.subject}</p>
          {item.lastSentAt && <p className="text-xs" style={{ color: isRecentReminder(item.lastSentAt) ? T.amber : T.inkSoft }}>Last reminder: {new Date(item.lastSentAt).toLocaleString()}{isRecentReminder(item.lastSentAt) && " · Recent"}</p>}
          {!!item.problems.length && <p className="text-sm" style={{ color: T.red }}>Excluded: {item.problems.join(" ")}</p>}
          <p className="my-3 whitespace-pre-wrap text-sm">{item.message}</p>
          <details className="mb-2"><summary className="cursor-pointer text-xs">Plain-text email preview</summary><pre className="mt-2 whitespace-pre-wrap break-words text-xs">{item.text}</pre></details>
          <details><summary className="cursor-pointer text-xs">Full email preview</summary><iframe title={`${item.label} email preview`} sandbox="" srcDoc={item.html} className="mt-2 h-80 w-full rounded bg-white" /></details>
        </article>)}
      </div>
      <div className="mt-4 flex justify-end gap-2"><Button disabled={selection.busy} onClick={() => setPreviews(null)}>Cancel</Button><Button kind="primary" disabled={selection.busy || !ready.length} onClick={() => void send()}>{selection.busy ? "Sending…" : `Send ${ready.length} reviewed reminders`}</Button></div>
    </Dialog>}
  </div>;
}
