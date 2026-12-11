"use client";
// The Invoices dashboard: what is owed, what is late, and every invoice with
// search, status filters and sorting.

import { DocumentListHeader, DocumentMetric as Metric, DocumentMetrics } from "./DocumentDashboardLayout";
import { useMemo } from "react";
import { T } from "@/app/admin/adminTheme";
import { PracticeBadge } from "../practice/PracticeBadge";
import type { InvoiceMetrics, InvoiceSummary } from "@/lib/invoices/adminView";
import { formatLongDate } from "@/lib/invoices/document";
import { formatCents } from "@/lib/invoices/money";
import { DASHBOARD_FILTERS, filterCounts, visibleInvoices, type DashboardFilter, type DashboardSort } from "./editorState";
import { Button, inputClass, inputStyle, Panel, StatusChip } from "./ui";
import { BulkToolbar, SelectionCheckbox } from "../bulk/BulkToolbar";
import { useBulkSelection } from "../bulk/useBulkSelection";
import { invoiceBulkActions } from "../bulk/actions";

import { useRememberedView } from "../views/useRememberedView";
import { SavedViews } from "../views/SavedViews";
import { ReminderReview } from "../bulk/ReminderReview";
import { InvoiceListAlerts } from "./InvoiceListAlerts";
import { DocumentQuickActions } from "../bulk/DocumentQuickActions";

const SORTS: readonly { key: DashboardSort; label: string }[] = [
  { key: "newest", label: "Newest first" }, { key: "due", label: "Due soonest" },
  { key: "outstanding", label: "Most outstanding" }, { key: "client", label: "Client A–Z" },
];

const shortDate = (iso: string | null) => (iso ? formatLongDate(iso).replace(/^(\w{3})\w*/, "$1") : "—");

function Metrics({ metrics }: { metrics: InvoiceMetrics }) {
  const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  return (
    <DocumentMetrics>
      <Metric label="Outstanding" value={formatCents(metrics.outstandingCents)} detail={`${plural(metrics.awaitingPayment, "invoice")} awaiting payment`} />
      <Metric label="Overdue" value={formatCents(metrics.overdueCents)} detail={plural(metrics.overdue, "invoice")} color={metrics.overdueCents > 0 ? T.red : T.ink} />
      <Metric label="Received this month" value={formatCents(metrics.receivedThisMonthCents)} detail="Recorded on invoices" color={T.green} />
      <Metric label="Drafts" value={String(metrics.drafts)} detail="Not sent to anyone" />
    </DocumentMetrics>
  );
}

function Row({ row, onOpen, checked, disabled, onSelect, showToast, onChanged }: { onChanged: () => void; showToast: (message: string, ok?: boolean) => void; row: InvoiceSummary; onOpen: (id: string) => void; checked: boolean; disabled: boolean; onSelect: () => void }) {
  const money = (cents: number, color: string = T.ink) => <span className="tabular-nums" style={{ fontFamily: T.mono, color }}>{formatCents(cents)}</span>;
  return (
    <li><div className="flex items-center">
      <SelectionCheckbox label={`Select invoice #${row.number} for ${row.clientName || "No client"}`} checked={checked} disabled={disabled} onChange={onSelect} />
      <button type="button" disabled={disabled} onClick={() => onOpen(row.id)}
        className="grid min-w-0 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-2 xl:gap-x-4 xl:px-4 py-3 text-left transition-colors hover:bg-black/[0.04] xl:grid-cols-[4.5rem_minmax(0,1.6fr)_minmax(0,1fr)_6.5rem_6.5rem_6.5rem_7.5rem]"
        style={{ borderTop: `1px solid ${T.rowBorder}` }}>
        <span className="col-start-1 row-start-2 text-xs xl:col-auto xl:row-auto xl:text-sm" style={{ color: T.amber, fontFamily: T.mono }}>#{row.number}</span>
        <span className="col-start-1 row-start-1 min-w-0 xl:col-auto xl:row-auto">
          <span className="flex items-center gap-2 text-sm font-semibold" style={{ color: T.ink }}><span className="truncate">{row.clientName || "No client yet"}</span>{row.practice && <PracticeBadge />}</span>
          <span className="block truncate text-xs" style={{ color: T.inkSoft }}>
            {[row.serviceLabel, row.sessionDate && `Session ${shortDate(row.sessionDate)}`].filter(Boolean).join(" · ") || "No session details"}
            {row.blocked && <span style={{ color: T.amber }}> · needs attention</span>}
            {row.scheduleProblem && <span style={{ color: T.red }}> · no payment schedule</span>}
            {row.pendingReports > 0 && <span style={{ color: T.amber }}> · payment reported, not verified</span>}
          </span>
        </span>
        <span className="hidden text-xs xl:block" style={{ color: T.inkSoft }}>
          <span className="block">Issued {shortDate(row.issueDate)}</span>
          <span className="block">Due {shortDate(row.dueDate)}</span>
        </span>
        <span className="hidden text-right text-sm xl:block">{money(row.totalCents)}</span>
        <span className="hidden text-right text-sm xl:block">{money(row.paidCents, row.paidCents > 0 ? T.green : T.inkFaint)}</span>
        <span className="hidden text-right text-sm xl:block">{money(row.outstandingCents, row.overdueCents > 0 ? T.red : T.ink)}</span>
        <span className="col-start-2 row-start-1 justify-self-end xl:col-auto xl:row-auto"><StatusChip status={row.status} /></span>
        {row.dueDate && <span className="col-start-2 row-start-2 text-right text-xs xl:hidden" style={{ color: row.overdueCents > 0 ? T.red : T.inkSoft }}>Due {shortDate(row.dueDate)}</span>}
        <span className="col-span-2 flex flex-wrap justify-between gap-x-2 text-xs xl:hidden" style={{ color: T.inkSoft }}>
          <span>Total {money(row.totalCents)}</span><span>Paid {money(row.paidCents)}</span><span>Owed {money(row.outstandingCents, row.overdueCents > 0 ? T.red : T.ink)}</span>
        </span>
      </button>
      </div><DocumentQuickActions canDelete={row.status === "void"} onChanged={onChanged} type="invoices" id={row.id} email={row.clientEmail} canCopy={!["draft", "void"].includes(row.status)} disabled={disabled} showToast={showToast} />
    </li>
  );
}

function ListHeader() {
  const cell = "text-[10px] font-black uppercase tracking-[0.14em]";
  return (
    <div className="ml-11 hidden grid-cols-[4.5rem_minmax(0,1.6fr)_minmax(0,1fr)_6.5rem_6.5rem_6.5rem_7.5rem] gap-x-4 px-4 pb-2 xl:grid" style={{ color: T.inkFaint }}>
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
    <div className="min-w-0 space-y-3 md:space-y-5">
      <DocumentListHeader title="Invoices" createLabel="New invoice" onNew={onNew}>
          <Button onClick={onSettings}>Payment settings</Button>
          <a href={exportUrl} className="rounded-full px-4 py-2 text-sm font-semibold" style={{ background: T.inset, color: T.ink, border: `1px solid ${T.borderStrong}` }}>Export CSV</a>
          <Button onClick={onPractice}>Practice invoice</Button>
      </DocumentListHeader>
      <Metrics metrics={metrics} />
      <Button className="w-full sm:hidden" kind="primary" onClick={onNew}>New invoice</Button>
      <InvoiceListAlerts invoices={invoices} onOpen={onOpen} onChanged={onChanged} showToast={showToast} />
      <Panel className="!p-0">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 p-3 pb-0 sm:flex sm:p-4 sm:pb-0">
          <input type="search" value={query} onChange={(event) => remembered.setView(current => ({ ...current, query: event.target.value }))} placeholder="Search invoices…" aria-label="Search invoices"
            className={`${inputClass} md:max-w-xs`} style={inputStyle} />
          <select value={sort} onChange={(event) => remembered.setView(current => ({ ...current, sort: event.target.value as DashboardSort }))} aria-label="Sort invoices" className={`${inputClass} !w-auto max-w-28 sm:max-w-none`} style={{ ...inputStyle, colorScheme: "light" }}>
            {SORTS.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
          </select>
        </div>
        <details className="mx-3 mb-2 rounded-lg sm:mx-4">
          <summary className="w-fit cursor-pointer py-1 text-xs font-semibold" style={{ color: T.inkSoft }}>Saved views</summary>
          <SavedViews state={remembered} presets={[{ name: "Unpaid invoices", value: { filter: "unpaid", query: "", sort: "due" } }, { name: "Overdue invoices", value: { filter: "overdue", query: "", sort: "due" } }]} />
        </details>
        <div className="flex gap-1.5 overflow-x-auto px-3 pb-2 sm:px-4" role="tablist" aria-label="Filter by status">
          {DASHBOARD_FILTERS.map(({ key, label }) => (
            <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => remembered.setView(current => ({ ...current, filter: key }))}
              className="whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold"
              style={filter === key ? { background: T.action, color: T.actionText } : { background: T.inset, color: T.inkSoft }}>
              {label} <span>{counts[key]}</span>
            </button>
          ))}
        </div>
        <BulkToolbar noun="invoices" visibleCount={rows.length} selection={selection} actions={invoiceBulkActions}
          label={row => `#${row.number} · ${row.clientName || "No client"}`} onChanged={onChanged} showToast={showToast} />
        <ReminderReview type="invoices" selection={selection} eligible={row => !row.practice && row.outstandingCents > 0 && row.pendingReports === 0 && !row.scheduleProblem} onChanged={onChanged} showToast={showToast} />
        <ListHeader />
        {rows.length ? <ul>{rows.map((row) => <Row key={row.id} onChanged={onChanged} showToast={showToast} row={row} onOpen={onOpen} checked={selection.has(row.id)} disabled={selection.busy} onSelect={() => selection.toggle(row.id)} />)}</ul> : (
          <p className="px-4 py-10 text-center text-sm" style={{ color: T.inkSoft, borderTop: `1px solid ${T.rowBorder}` }}>
            {invoices.length ? "No invoices match." : "No invoices yet. Start one from a booking, or a blank one."}
          </p>
        )}
      </Panel>
    </div>
  );
}
