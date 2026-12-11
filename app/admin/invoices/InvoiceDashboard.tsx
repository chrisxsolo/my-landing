"use client";
// The Invoices dashboard: what is owed, what is late, and every invoice with
// search, status filters and sorting.

import { useMemo } from "react";
import { T } from "@/app/admin/adminTheme";
import { PracticeBadge } from "../practice/PracticeBadge";
import type { InvoiceMetrics, InvoiceSummary } from "@/lib/invoices/adminView";
import { formatLongDate } from "@/lib/invoices/document";
import { formatCents } from "@/lib/invoices/money";
import { DASHBOARD_FILTERS, filterCounts, visibleInvoices, type DashboardFilter, type DashboardSort } from "./editorState";
import { Button, inputClass, inputStyle, Notice, Panel, StatusChip } from "./ui";
import { BulkToolbar, SelectionCheckbox } from "../bulk/BulkToolbar";
import { useBulkSelection } from "../bulk/useBulkSelection";
import { invoiceBulkActions } from "../bulk/actions";

import { useRememberedView } from "../views/useRememberedView";
import { SavedViews } from "../views/SavedViews";
import { ReminderReview } from "../bulk/ReminderReview";
import { DocumentQuickActions } from "../bulk/DocumentQuickActions";

const SORTS: readonly { key: DashboardSort; label: string }[] = [
  { key: "newest", label: "Newest first" }, { key: "due", label: "Due soonest" },
  { key: "outstanding", label: "Most outstanding" }, { key: "client", label: "Client A–Z" },
];

const shortDate = (iso: string | null) => (iso ? formatLongDate(iso).replace(/^(\w{3})\w*/, "$1") : "—");

function Metric({ label, value, detail, color = T.ink }: { label: string; value: string; detail: string; color?: string }) {
  return (
    <div className="rounded-2xl p-4" style={{ background: T.panel, border: `1px solid ${T.border}` }}>
      <p className="text-[10px] font-black uppercase tracking-[0.16em]" style={{ color: T.inkFaint }}>{label}</p>
      <p className="mt-2 text-2xl tabular-nums" style={{ color, fontFamily: T.display }}>{value}</p>
      <p className="mt-1 text-xs" style={{ color: T.inkSoft }}>{detail}</p>
    </div>
  );
}

function Metrics({ metrics }: { metrics: InvoiceMetrics }) {
  const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Metric label="Outstanding" value={formatCents(metrics.outstandingCents)} detail={`${plural(metrics.awaitingPayment, "invoice")} awaiting payment`} />
      <Metric label="Overdue" value={formatCents(metrics.overdueCents)} detail={plural(metrics.overdue, "invoice")} color={metrics.overdueCents > 0 ? T.red : T.ink} />
      <Metric label="Received this month" value={formatCents(metrics.receivedThisMonthCents)} detail="Recorded on invoices" color={T.green} />
      <Metric label="Drafts" value={String(metrics.drafts)} detail="Not sent to anyone" />
    </div>
  );
}

function Row({ row, onOpen, checked, disabled, onSelect, showToast }: { showToast: (message: string, ok?: boolean) => void; row: InvoiceSummary; onOpen: (id: string) => void; checked: boolean; disabled: boolean; onSelect: () => void }) {
  const money = (cents: number, color: string = T.ink) => <span className="tabular-nums" style={{ fontFamily: T.mono, color }}>{formatCents(cents)}</span>;
  return (
    <li><div className="flex items-center">
      <SelectionCheckbox label={`Select invoice #${row.number} for ${row.clientName || "No client"}`} checked={checked} disabled={disabled} onChange={onSelect} />
      <button type="button" disabled={disabled} onClick={() => onOpen(row.id)}
        className="grid min-w-0 w-full grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-left transition-colors hover:bg-white/[0.04] md:grid-cols-[4.5rem_minmax(0,1.6fr)_minmax(0,1fr)_6.5rem_6.5rem_6.5rem_7.5rem]"
        style={{ borderTop: `1px solid ${T.rowBorder}` }}>
        <span className="text-sm" style={{ color: T.amber, fontFamily: T.mono }}>#{row.number}</span>
        <span className="min-w-0">
          <span className="flex items-center gap-2 text-sm font-semibold" style={{ color: T.ink }}><span className="truncate">{row.clientName || "No client yet"}</span>{row.practice && <PracticeBadge />}</span>
          <span className="block truncate text-xs" style={{ color: T.inkSoft }}>
            {[row.serviceLabel, row.sessionDate && `Session ${shortDate(row.sessionDate)}`].filter(Boolean).join(" · ") || "No session details"}
            {row.blocked && <span style={{ color: T.amber }}> · needs attention</span>}
            {row.scheduleProblem && <span style={{ color: T.red }}> · no payment schedule</span>}
            {row.pendingReports > 0 && <span style={{ color: T.amber }}> · payment reported, not verified</span>}
          </span>
        </span>
        <span className="hidden text-xs md:block" style={{ color: T.inkSoft }}>
          <span className="block">Issued {shortDate(row.issueDate)}</span>
          <span className="block">Due {shortDate(row.dueDate)}</span>
        </span>
        <span className="hidden text-right text-sm md:block">{money(row.totalCents)}</span>
        <span className="hidden text-right text-sm md:block">{money(row.paidCents, row.paidCents > 0 ? T.green : T.inkFaint)}</span>
        <span className="hidden text-right text-sm md:block">{money(row.outstandingCents, row.overdueCents > 0 ? T.red : T.ink)}</span>
        <span className="justify-self-end"><StatusChip status={row.status} /></span>
        <span className="col-span-3 flex justify-between text-xs md:hidden" style={{ color: T.inkSoft }}>
          <span>Total {money(row.totalCents)}</span><span>Paid {money(row.paidCents)}</span><span>Owed {money(row.outstandingCents, row.overdueCents > 0 ? T.red : T.ink)}</span>
        </span>
      </button>
      </div><DocumentQuickActions type="invoices" id={row.id} email={row.clientEmail} canCopy={!["draft", "void"].includes(row.status)} disabled={disabled} showToast={showToast} />
    </li>
  );
}

/** Client reports waiting for review. Its own block on purpose: these are claims, and none of the money figures above include them. */
function ReportsToReview({ invoices, onOpen }: { invoices: InvoiceSummary[]; onOpen: (id: string) => void }) {
  const waiting = invoices.filter((row) => row.pendingReports > 0);
  if (!waiting.length) return null;
  const count = waiting.reduce((total, row) => total + row.pendingReports, 0);
  return (
    <Notice tone="amber">
      <p className="font-semibold">{count} client payment report{count === 1 ? "" : "s"} to review</p>
      <p className="text-xs" style={{ color: T.inkSoft }}>Clients say they sent these. Nothing is counted as paid until you verify the money and record it.</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {waiting.map((row) => (
          <li key={row.id}><Button small onClick={() => onOpen(row.id)}>#{row.number} · {row.clientName || "No client"}{row.pendingReports > 1 ? ` (${row.pendingReports})` : ""}</Button></li>
        ))}
      </ul>
    </Notice>
  );
}

function ListHeader() {
  const cell = "text-[10px] font-black uppercase tracking-[0.14em]";
  return (
    <div className="ml-11 hidden grid-cols-[4.5rem_minmax(0,1.6fr)_minmax(0,1fr)_6.5rem_6.5rem_6.5rem_7.5rem] gap-x-4 px-4 pb-2 md:grid" style={{ color: T.inkFaint }}>
      <span className={cell}>Invoice</span><span className={cell}>Client</span><span className={cell}>Dates</span>
      <span className={`${cell} text-right`}>Total</span><span className={`${cell} text-right`}>Paid</span><span className={`${cell} text-right`}>Outstanding</span>
      <span className={`${cell} text-right`}>Status</span>
    </div>
  );
}

export interface InvoiceDashboardProps {
  invoices: InvoiceSummary[];
  metrics: InvoiceMetrics;
  onOpen: (id: string) => void;
  onNew: () => void;
  onSettings: () => void;
  /** Opens the practice client: a rehearsal invoice that only ever goes to the photographer. */
  onPractice: () => void;
  exportUrl: string;
  onChanged: () => void;
  showToast: (message: string, ok?: boolean) => void;
}

export function InvoiceDashboard({ invoices, metrics, onOpen, onNew, onSettings, onPractice, exportUrl, onChanged, showToast }: InvoiceDashboardProps) {
  const remembered = useRememberedView<{ filter: DashboardFilter; query: string; sort: DashboardSort }>("invoices", { filter: "all", query: "", sort: "newest" }, { filter: DASHBOARD_FILTERS.map(item => item.key), sort: SORTS.map(item => item.key) });
  const { filter, query, sort } = remembered.view;
  const counts = useMemo(() => filterCounts(invoices), [invoices]);
  const rows = useMemo(() => visibleInvoices(invoices, filter, query, sort), [invoices, filter, query, sort]);
  const selection = useBulkSelection(rows, JSON.stringify([filter, query]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: T.amber }}>Client work</p>
          <h2 className="text-3xl" style={{ color: T.ink, fontFamily: T.display }}>Invoices</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={onSettings}>Payment settings</Button>
          <a href={exportUrl} className="rounded-full px-4 py-2 text-sm font-semibold" style={{ background: T.inset, color: T.ink, border: `1px solid ${T.borderStrong}` }}>Export CSV</a>
          <Button onClick={onPractice}>Practice invoice</Button>
          <Button kind="primary" onClick={onNew}>New invoice</Button>
        </div>
      </div>
      <Metrics metrics={metrics} />
      <ReportsToReview invoices={invoices} onOpen={onOpen} />
      <Panel className="!p-0">
        <SavedViews state={remembered} presets={[{ name: "Unpaid invoices", value: { filter: "unpaid", query: "", sort: "due" } }, { name: "Overdue invoices", value: { filter: "overdue", query: "", sort: "due" } }]} />
        <div className="flex flex-wrap items-center gap-2 p-4">
          <input type="search" value={query} onChange={(event) => remembered.setView(current => ({ ...current, query: event.target.value }))} placeholder="Search number, client or email" aria-label="Search invoices"
            className={`${inputClass} md:max-w-xs`} style={inputStyle} />
          <select value={sort} onChange={(event) => remembered.setView(current => ({ ...current, sort: event.target.value as DashboardSort }))} aria-label="Sort invoices" className={`${inputClass} !w-auto`} style={{ ...inputStyle, colorScheme: "dark" }}>
            {SORTS.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
          </select>
        </div>
        <div className="flex gap-1.5 overflow-x-auto px-4 pb-4" role="tablist" aria-label="Filter by status">
          {DASHBOARD_FILTERS.map(({ key, label }) => (
            <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => remembered.setView(current => ({ ...current, filter: key }))}
              className="whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold"
              style={filter === key ? { background: T.action, color: T.actionText } : { background: T.inset, color: T.inkSoft }}>
              {label} <span className="opacity-70">{counts[key]}</span>
            </button>
          ))}
        </div>
        <BulkToolbar noun="invoices" visibleCount={rows.length} selection={selection} actions={invoiceBulkActions}
          label={row => `#${row.number} · ${row.clientName || "No client"}`} onChanged={onChanged} showToast={showToast} />
        <ReminderReview type="invoices" selection={selection} eligible={row => !row.practice && row.outstandingCents > 0 && row.pendingReports === 0 && !row.scheduleProblem} onChanged={onChanged} showToast={showToast} />
        <ListHeader />
        {rows.length ? <ul>{rows.map((row) => <Row key={row.id} showToast={showToast} row={row} onOpen={onOpen} checked={selection.has(row.id)} disabled={selection.busy} onSelect={() => selection.toggle(row.id)} />)}</ul> : (
          <p className="px-4 py-10 text-center text-sm" style={{ color: T.inkSoft, borderTop: `1px solid ${T.rowBorder}` }}>
            {invoices.length ? "No invoices match." : "No invoices yet. Start one from a booking, or a blank one."}
          </p>
        )}
      </Panel>
    </div>
  );
}
