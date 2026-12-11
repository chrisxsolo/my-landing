"use client";
import { useContext, useRef, useState } from "react";
import { C } from "@/lib/colors";
import { T } from "../invoices/editorTheme";
import { InvoiceLightTheme } from "../invoices/InvoiceWorkspace";
import { Button, Dialog, inputClass, inputStyle } from "../invoices/ui";
import { runBulkAction, type BulkAction, type BulkResult } from "./runBulkAction";
import type { BulkSelection } from "./useBulkSelection";

export function SelectionCheckbox({ label, checked, disabled, onChange, mixed = false }: {
  label: string; checked: boolean; disabled?: boolean; onChange: () => void; mixed?: boolean;
}) {
  return <label className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center">
    <input type="checkbox" aria-label={label} checked={checked} disabled={disabled} onChange={onChange}
      ref={element => { if (element) element.indeterminate = mixed; }}
      className="h-4 w-4 cursor-pointer" style={{ accentColor: C.admin.action }} />
  </label>;
}

type Job<Row> = { action: BulkAction<Row>; rows: Row[] };
interface Props<Row extends { id: string }> {
  onCompleted?: (actionId: string, rows: Row[], outcome: BulkResult) => void;
  noun: string;
  visibleCount: number;
  selection: BulkSelection<Row>;
  actions: BulkAction<Row>[];
  label: (row: Row) => string;
  onChanged: () => void;
  showToast: (message: string, ok?: boolean) => void;
}

export function BulkToolbar<Row extends { id: string }>(props: Props<Row>) {
  const { selection, label, onChanged, showToast } = props;
  const light = useContext(InvoiceLightTheme);
  const [job, setJob] = useState<Job<Row> | null>(null);
  const [result, setResult] = useState<{ outcome: BulkResult; labels: Map<string, string>; action: string } | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const running = useRef(false);
  async function execute(reason: string) {
    if (!job || running.current) return;
    running.current = true;
    selection.setBusy(true);
    setResult(null);
    try {
      const outcome = await runBulkAction(job.rows, job.action, reason, (done, total) => setProgress({ done, total }));
      setResult({ outcome, labels: new Map(job.rows.map(row => [row.id, label(row)])), action: job.action.label });
      selection.remove(outcome.succeeded);
      showToast(`${job.action.label}: ${outcome.succeeded.length} completed, ${outcome.failed.length} failed, ${outcome.skipped.length} skipped.`, !outcome.failed.length);
      props.onCompleted?.(job.action.id, job.rows, outcome);
      onChanged();
    } finally {
      running.current = false;
      selection.setBusy(false);
      setJob(null);
    }
  }
  return <div className={!selection.selected.length && ["invoices", "contracts"].includes(props.noun) ? "px-2 py-1" : "space-y-3 px-4 py-3"} style={light ? { background: C.p1_08 } : { background: T.inset, color: T.ink }}>
    <SelectionControls {...props} onAction={action => setJob({ action, rows: [...selection.selected] })} />
    {selection.busy && job && <p role="status" aria-live="polite">Processing {progress.done} of {progress.total}… Keep this tab open.</p>}
    {result && <div role="status" className="text-sm">
      <p>{result.action}: {result.outcome.succeeded.length} completed · {result.outcome.skipped.length} skipped · {result.outcome.failed.length} failed</p>
      {!!result.outcome.failed.length && <details open className="mt-2">
        <summary>Items needing attention — check their current state before retrying</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">{result.outcome.failed.map(failure => <li key={failure.id}>{result.labels.get(failure.id)}: {failure.message}</li>)}</ul>
      </details>}
      <button type="button" className="mt-2 underline" onClick={() => setResult(null)}>Dismiss results</button>
    </div>}
    {job && <BulkConfirmation job={job} label={label} busy={selection.busy} progress={progress} onClose={() => { if (!running.current) setJob(null); }} onConfirm={execute} />}
  </div>;
}

function BulkConfirmation<Row extends { id: string }>({ job, label, busy, progress, onClose, onConfirm }: {
  job: Job<Row>; label: (row: Row) => string; busy: boolean; onClose: () => void; onConfirm: (reason: string) => Promise<void>;
  progress: { done: number; total: number };
}) {
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const eligible = job.rows.filter(job.action.eligible);
  const skipped = job.rows.length - eligible.length;
  const invalid = (job.action.requiresReason && reason.trim().length < 3) || (job.action.confirmation && confirmation !== job.action.confirmation);
  return <Dialog title={`${job.action.label} · ${eligible.length} selected`} onClose={onClose}>
    <p className="text-sm">{job.action.description}</p>
    {skipped > 0 && <p className="mt-3 text-sm">{skipped} selected item(s) are not eligible and will be skipped.</p>}
    <ul className="my-4 max-h-40 list-disc overflow-auto pl-5 text-sm">{eligible.map(row => <li key={row.id}>{label(row)}</li>)}</ul>
    {job.action.requiresReason && <label className="mb-4 block text-sm">Reason (saved in each record’s history)
      <textarea autoFocus value={reason} onChange={event => setReason(event.target.value)} maxLength={500} disabled={busy} className={`${inputClass} mt-2`} style={inputStyle} />
    </label>}
    {job.action.confirmation && <label className="mb-4 block text-sm">Type {job.action.confirmation} to confirm
      <input autoFocus value={confirmation} onChange={event => setConfirmation(event.target.value)} disabled={busy} autoComplete="off" className={`${inputClass} mt-2`} style={inputStyle} />
    </label>}
    {busy && <p role="status" className="mb-3 text-sm">Processing {progress.done} of {progress.total}… Keep this tab open.</p>}
    <div className="flex justify-end gap-2">
      <Button disabled={busy} onClick={onClose}>Cancel</Button>
      <Button kind={job.action.danger ? "danger" : "primary"} disabled={busy || !!invalid || !eligible.length} onClick={() => void onConfirm(reason.trim())}>
        {busy ? "Processing…" : `Confirm ${job.action.label.toLowerCase()}`}
      </Button>
    </div>
  </Dialog>;
}

function SelectionControls<Row extends { id: string }>({ noun, visibleCount, selection, actions, onAction }: Props<Row> & { onAction: (action: BulkAction<Row>) => void }) {
  const light = useContext(InvoiceLightTheme);
  return <>
    <div className="flex flex-wrap items-center gap-2" aria-label={`${noun} bulk actions`}>
      <SelectionCheckbox label={`Select all ${visibleCount} visible ${noun}`} checked={visibleCount > 0 && selection.selected.length === visibleCount}
        mixed={selection.selected.length > 0 && selection.selected.length < visibleCount}
        disabled={selection.busy || !visibleCount} onChange={() => selection.selected.length === visibleCount ? selection.clear() : selection.selectAll()} />
      <span className="text-sm" role="status">{selection.selected.length ? `${selection.selected.length} selected` : `Select ${noun}`}</span>
      {!!selection.selected.length && <>
        <button type="button" className="px-2 py-2 text-xs underline" disabled={selection.busy} onClick={selection.clear}>Clear selection</button>
        {actions.map(action => {
          const count = selection.selected.filter(action.eligible).length;
          return <button key={action.id} type="button" disabled={selection.busy || !count}
            className="rounded-lg border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40"
            style={light ? (action.danger ? { color: C.danger, background: C.dangerBg } : undefined) : { color: action.danger ? T.red : T.ink, background: action.danger ? T.redBg : T.inset, borderColor: T.borderStrong }}
            onClick={() => onAction(action)}>{action.label} ({count})</button>;
        })}
      </>}
    </div>
    <p className={!selection.selected.length && ["invoices", "contracts"].includes(noun) ? "sr-only" : light ? "text-xs opacity-75" : "text-xs"} style={light ? undefined : { color: T.inkSoft }}>Select all applies only to the {visibleCount} visible {noun}. Changing filters clears the selection.</p>
  </>;
}
