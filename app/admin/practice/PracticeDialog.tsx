"use client";
import { PT, dateForDisplay } from "@/lib/pacific";
// The practice client: one reusable identity for rehearsing an invoice or a
// contract from start to finish. Starting one only makes a draft. Nothing is
// sent from here, and a practice email can only reach the connected Gmail inbox.

import { useCallback, useEffect, useState } from "react";
import { T } from "@/app/admin/adminTheme";
import type { PracticeDocumentSummary, PracticeKind } from "@/lib/practice/documents";
import { errorMessage } from "../invoices/invoicesApi";
import { Button, Dialog, Notice } from "../invoices/ui";
import { practiceApi, type PracticeOverview } from "./practiceApi";

interface Props {
  kind: PracticeKind;
  onClose: () => void;
  /** Opens the practice document in this tab's editor. */
  onOpen: (id: string) => void;
  /** The list behind the dialog is out of date. */
  onChanged: () => void;
  showToast: (msg: string, ok?: boolean) => void;
}

const STATUS_LABELS: Record<string, string> = { draft: "Draft", sent: "Sent", void: "Void", declined: "Declined" };
const shortDate = (iso: string) => dateForDisplay(iso).toLocaleDateString("en-US", { timeZone: PT, month: "short", day: "numeric" });

function Inbox({ overview }: { overview: PracticeOverview }) {
  if (!overview.inbox) return <Notice tone="amber">Gmail is not connected, so there is no practice inbox yet. Connect Gmail from Inquiries, then come back.</Notice>;
  return (
    <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
      <dt style={{ color: T.inkSoft }}>Practice client</dt>
      <dd className="font-semibold" style={{ color: T.ink }}>{overview.clientName}</dd>
      <dt style={{ color: T.inkSoft }}>Practice inbox</dt>
      <dd className="break-all font-semibold" style={{ color: T.ink }}>{overview.inbox} <span className="font-normal" style={{ color: T.inkSoft }}>(your connected Gmail)</span></dd>
    </dl>
  );
}

function Documents({ kind, rows, onOpen }: { kind: PracticeKind; rows: readonly PracticeDocumentSummary[]; onOpen: (id: string) => void }) {
  if (!rows.length) return <p className="text-sm" style={{ color: T.inkSoft }}>No practice {kind}s yet.</p>;
  return (
    <ul aria-label={`Practice ${kind}s`} className="max-h-56 overflow-y-auto">
      {rows.map((row) => (
        <li key={row.id}>
          <button type="button" aria-label={`Open practice ${kind} #${row.number}`} onClick={() => onOpen(row.id)} className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-black/[0.05]">
            <span className="text-sm" style={{ color: T.ink }}><span style={{ color: T.amber, fontFamily: T.mono }}>#{row.number}</span> · {STATUS_LABELS[row.status] ?? row.status}</span>
            <span className="text-xs" style={{ color: T.inkSoft }}>Started {shortDate(row.createdAt)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** What clearing would do, counted from the practice documents that exist right now. */
export function resetSummary(overview: PracticeOverview): string {
  const all = [...overview.invoices, ...overview.contracts];
  const drafts = all.filter((row) => row.status === "draft").length;
  const issued = all.filter((row) => row.status !== "draft" && row.status !== "void").length;
  const parts = [drafts ? `delete ${counted(drafts, "practice draft")}` : "", issued ? `void ${counted(issued, "practice document")} already sent or signed (kept with their history)` : ""].filter(Boolean);
  return parts.length ? `This will ${parts.join(" and ")}.` : "Every practice document is already void. Nothing will change.";
}

function ResetConfirm({ overview, busy, onCancel, onConfirm }: { overview: PracticeOverview; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  return (
    <div role="group" aria-label="Clear practice invoices and contracts" className="space-y-3 rounded-xl p-3" style={{ border: `1px solid ${T.red}` }}>
      <p className="text-sm" style={{ color: T.ink }}>
        <strong>Clear all practice invoices and contracts?</strong> {resetSummary(overview)} Real invoices and contracts are not touched.
      </p>
      <div className="flex justify-end gap-2">
        <Button kind="quiet" disabled={busy} onClick={onCancel}>Keep them</Button>
        <Button kind="danger" disabled={busy} onClick={onConfirm}>{busy ? "Clearing…" : "Clear practice documents"}</Button>
      </div>
    </div>
  );
}

type Handlers = Pick<Props, "kind" | "onOpen" | "onChanged" | "showToast">;

/** The practice client as the server last described it, and the two things that can be done from here. */
function usePractice({ kind, onOpen, onChanged, showToast }: Handlers) {
  const [overview, setOverview] = useState<PracticeOverview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => practiceApi.overview().then(setOverview, (failure) => setError(errorMessage(failure))), []);
  useEffect(() => { void load(); }, [load]);

  async function start(fresh: boolean) {
    setBusy(true);
    setError(null);
    try {
      const started = await practiceApi.start(kind, fresh);
      showToast(started.reused ? `Opened practice ${kind} #${started.number}` : `Practice ${kind} #${started.number} started as a draft. Nothing was sent.`);
      onChanged();
      onOpen(started.id);
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  }

  async function reset() {
    setBusy(true);
    setError(null);
    try {
      const result = await practiceApi.reset();
      showToast(`Practice cleared: ${result.deleted} draft${result.deleted === 1 ? "" : "s"} deleted, ${result.voided} voided and kept.`);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      // Read again even after a failure: a clear that stopped part-way has still changed the list.
      onChanged();
      await load();
      setBusy(false);
    }
  }
  return { overview, busy, error, start, reset, retry: () => { setError(null); void load(); } };
}

export function PracticeDialog({ kind, onClose, onOpen, onChanged, showToast }: Props) {
  const { overview, busy, error, start, reset, retry } = usePractice({ kind, onOpen, onChanged, showToast });
  const [confirming, setConfirming] = useState(false);
  const rows = overview ? (kind === "invoice" ? overview.invoices : overview.contracts) : [];
  // The same draft the server would carry on with: one addressed to the inbox connected now.
  const draft = rows.find((row) => row.status === "draft" && row.email === overview?.inbox) ?? null;
  const total = overview ? overview.invoices.length + overview.contracts.length : 0;
  const ready = overview !== null && overview.inbox !== null && !busy;
  return (
    <Dialog title={`Practice ${kind}`} onClose={onClose}>
      <div className="space-y-4">
        {error && <Notice tone="red">{error} {!overview && <Button small onClick={retry}>Try again</Button>}</Notice>}
        <p className="text-sm" style={{ color: T.inkSoft }}>
          Rehearse the whole {kind} from draft to {kind === "invoice" ? "receipt" : "signature"} without touching a real client. A practice {kind} is marked Practice everywhere,
          is left out of your totals, and can only be emailed to your own inbox.
        </p>
        {kind === "contract" && (
          <p className="text-sm" style={{ color: T.inkSoft }}>
            To sign a practice contract as the client, send it, then choose <strong style={{ color: T.ink }}>Practice as client</strong> on the contract or at the top of its client page.
            Without that, the link shows you a preview with no signing steps, because you are signed in. Opening the link in a private window works too.
          </p>
        )}
        {!overview && !error && <p className="text-sm" style={{ color: T.inkSoft }}>Loading the practice client…</p>}
        {overview && <Inbox overview={overview} />}
        {overview && <Documents kind={kind} rows={rows} onOpen={onOpen} />}
        {confirming && overview && <ResetConfirm overview={overview} busy={busy} onCancel={() => setConfirming(false)} onConfirm={() => void reset().then(() => setConfirming(false))} />}
        <div className="flex flex-wrap justify-between gap-2 pt-3" style={{ borderTop: `1px solid ${T.rowBorder}` }}>
          <Button kind="quiet" disabled={busy || total === 0 || confirming} onClick={() => setConfirming(true)}>Clear all practice invoices and contracts…</Button>
          <span className="flex flex-wrap gap-2">
            {draft && <Button disabled={!ready} onClick={() => start(true)}>Start another</Button>}
            <Button kind="primary" disabled={!ready} onClick={() => start(false)}>
              {busy ? "Working…" : draft ? `Open practice ${kind} #${draft.number}` : `Start a practice ${kind}`}
            </Button>
          </span>
        </div>
      </div>
    </Dialog>
  );
}
