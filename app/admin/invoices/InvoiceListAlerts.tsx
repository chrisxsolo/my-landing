"use client";

import { useEffect, useState } from "react";
import { T } from "@/app/admin/adminTheme";
import { LEDGER_METHOD_FOR } from "@/lib/invoices/constants";
import { formatCents } from "@/lib/invoices/money";
import type { InvoiceSummary } from "@/lib/invoices/adminView";
import type { InvoicePaymentReportRow } from "@/lib/invoices/types";
import { errorMessage, invoicesApi } from "./invoicesApi";
import { Button, Dialog, Notice, TextField } from "./ui";

type Props = { invoices: InvoiceSummary[]; onOpen: (id: string) => void; onChanged: () => void; showToast: (message: string, ok?: boolean) => void };
type DismissProps = { invoice: InvoiceSummary; onClose: () => void } & Pick<Props, "onChanged" | "showToast">;

function useReports({ invoice, onChanged, showToast }: DismissProps) {
  const [reports, setReports] = useState<InvoicePaymentReportRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    invoicesApi.detail(invoice.id).then(detail => {
      if (active) setReports(detail.reports.filter(report => report.status === "pending"));
    }, failure => {
      console.error("[invoice alerts] load failed", failure);
      if (active) { setError(errorMessage(failure)); showToast(errorMessage(failure), false); }
    });
    return () => { active = false; };
  }, [invoice.id, showToast]);
  async function dismiss(reportId: string, note: string) {
    if (busy) return;
    setBusy(true);
    try {
      await invoicesApi.dismissReport(invoice.id, reportId, note.trim());
      setReports(current => current?.filter(report => report.id !== reportId) ?? []);
      showToast("Report dismissed. Nothing was recorded.", true);
      onChanged();
    } catch (failure) {
      console.error("[invoice alerts] dismiss failed", failure);
      showToast(errorMessage(failure), false);
    } finally { setBusy(false); }
  }
  return { reports, busy, error, dismiss };
}

function DismissReports(props: DismissProps) {
  const { reports, busy, error, dismiss } = useReports(props);
  const [note, setNote] = useState("");
  return <Dialog title={`Dismiss payment alerts · Invoice #${props.invoice.number}`} onClose={busy ? () => {} : props.onClose}>
    <div className="space-y-4">
      <p className="text-sm" style={{ color: T.inkSoft }}>Dismiss a report to close it without recording money. The client will see that the report was closed. Invoice totals and recorded payments stay the same.</p>
      {error && <Notice tone="red">{error}</Notice>}
      {!reports && !error && <p role="status">Loading payment reports…</p>}
      {reports?.length === 0 && <p role="status">No payment alerts left to dismiss.</p>}
      {!!reports?.length && <TextField label="Reason (optional, kept in history)" value={note} onChange={value => setNote(value.slice(0, 500))} />}
      <ul className="space-y-3">
        {reports?.map(report => <li key={report.id} className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span>{formatCents(report.amount_cents)} by {LEDGER_METHOD_FOR[report.method]} · {new Date(report.reported_at).toLocaleString()}{report.reference ? ` · ${report.reference}` : ""}</span>
          <Button small kind="danger" disabled={busy} onClick={() => void dismiss(report.id, note)}>Dismiss report</Button>
        </li>)}
      </ul>
      <div className="flex justify-end"><Button disabled={busy} onClick={props.onClose}>Done</Button></div>
    </div>
  </Dialog>;
}

export function InvoiceListAlerts({ invoices, onOpen, onChanged, showToast }: Props) {
  const [selected, setSelected] = useState<InvoiceSummary | null>(null);
  const waiting = invoices.filter(row => row.pendingReports > 0);
  const count = waiting.reduce((total, row) => total + row.pendingReports, 0);
  return <>
    {count > 0 && <Notice tone="amber">
      <p className="font-semibold">{count} client payment report{count === 1 ? "" : "s"} to review</p>
      <p className="text-xs" style={{ color: T.inkSoft }}>Clients say they sent these. Nothing is counted as paid until you verify the money and record it.</p>
      <ul className="mt-2 flex flex-wrap gap-3">
        {waiting.map(row => <li key={row.id} className="flex flex-wrap items-center gap-1">
          <Button small onClick={() => onOpen(row.id)}>#{row.number} · {row.clientName || "No client"}{row.pendingReports > 1 ? ` (${row.pendingReports})` : ""}</Button>
          <Button small kind="quiet" aria-label={`Dismiss alerts for invoice #${row.number}`} onClick={() => setSelected(row)}>Dismiss…</Button>
        </li>)}
      </ul>
    </Notice>}
    {selected && <DismissReports key={selected.id} invoice={selected} onClose={() => setSelected(null)} onChanged={onChanged} showToast={showToast} />}
  </>;
}
