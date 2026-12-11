"use client";
// The Contracts dashboard: how many are drafts, out for signature, waiting on
// the photographer or signed, and every contract with search and status filters.

import { useMemo } from "react";
import { T } from "@/app/admin/adminTheme";
import { PracticeBadge } from "../practice/PracticeBadge";
import type { ContractMetrics, ContractSummary } from "@/lib/contracts/adminView";
import { Button, inputClass, inputStyle, Panel } from "../invoices/ui";
import { CONTRACT_FILTERS, contractFilterCounts, visibleContracts, type ContractFilter } from "./dashboardState";
import { ContractStatusChip, NONE, shortDate } from "./ui";
import { BulkToolbar, SelectionCheckbox } from "../bulk/BulkToolbar";
import { useBulkSelection } from "../bulk/useBulkSelection";
import { contractBulkActions } from "../bulk/actions";

import { useRememberedView } from "../views/useRememberedView";
import { SavedViews } from "../views/SavedViews";
import { ReminderReview } from "../bulk/ReminderReview";
import { DocumentQuickActions } from "../bulk/DocumentQuickActions";

const WIDE_COLUMNS = "xl:grid-cols-[4rem_minmax(0,1.4fr)_minmax(0,1fr)_4.5rem_4.5rem_6.5rem_6.5rem_6.5rem_9.5rem]";
const numbered = (value: number | null) => (value === null ? NONE : `#${value}`);

function Metric({ label, value, detail, color = T.ink }: { label: string; value: number; detail: string; color?: string }) {
  return (
    <div className="rounded-2xl p-4" style={{ background: T.panel, border: `1px solid ${T.border}` }}>
      <p className="text-[10px] font-black uppercase tracking-[0.16em]" style={{ color: T.inkFaint }}>{label}</p>
      <p className="mt-2 text-2xl tabular-nums" style={{ color, fontFamily: T.display }}>{value}</p>
      <p className="mt-1 text-xs" style={{ color: T.inkSoft }}>{detail}</p>
    </div>
  );
}

function Metrics({ metrics }: { metrics: ContractMetrics }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Metric label="Drafts" value={metrics.drafts} detail="Not sent to anyone" />
      <Metric label="Awaiting signature" value={metrics.awaiting} detail="Out with a client" />
      <Metric label="Needs your signature" value={metrics.needsCountersignature} detail="The client has signed" color={metrics.needsCountersignature > 0 ? T.amber : T.ink} />
      <Metric label="Signed" value={metrics.signed} detail="Every signature is in" color={T.green} />
    </div>
  );
}

function Row({ row, onOpen, checked, disabled, onSelect, showToast, onChanged }: { onChanged: () => void; showToast: (message: string, ok?: boolean) => void; row: ContractSummary; onOpen: (id: string) => void; checked: boolean; disabled: boolean; onSelect: () => void }) {
  const wide = "hidden text-xs xl:block";
  return (
    <li><div className="flex items-center">
      <SelectionCheckbox label={`Select contract #${row.contract_number} for ${row.client_name || "No client"}`} checked={checked} disabled={disabled} onChange={onSelect} />
      <button type="button" disabled={disabled} onClick={() => onOpen(row.id)}
        className={`grid min-w-0 w-full grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-left transition-colors hover:bg-white/[0.04] ${WIDE_COLUMNS}`}
        style={{ borderTop: `1px solid ${T.rowBorder}` }}>
        <span className="text-sm" style={{ color: T.amber, fontFamily: T.mono }}>#{row.contract_number}</span>
        <span className="min-w-0">
          <span className="flex items-center gap-2 text-sm font-semibold" style={{ color: T.ink }}><span className="truncate">{row.client_name || "No client yet"}</span>{row.practice && <PracticeBadge />}</span>
          <span className="block truncate text-xs" style={{ color: T.inkSoft }}>
            {row.client_email || "No email yet"}
            {row.needs_countersignature && <span style={{ color: T.amber }}> · needs your signature</span>}
          </span>
        </span>
        <span className={`${wide} truncate`} style={{ color: T.inkSoft }}>{row.service_label || NONE}</span>
        <span className={wide} style={{ color: T.inkSoft, fontFamily: T.mono }}>{numbered(row.inquiry_id)}</span>
        <span className={wide} style={{ color: T.inkSoft, fontFamily: T.mono }}>{numbered(row.invoice_number)}</span>
        <span className={wide} style={{ color: T.inkSoft }}>{shortDate(row.created_at)}</span>
        <span className={wide} style={{ color: T.inkSoft }}>{shortDate(row.sent_at)}</span>
        <span className={wide} style={{ color: row.signed_at ? T.green : T.inkSoft }}>{shortDate(row.signed_at)}</span>
        <span className="justify-self-end"><ContractStatusChip status={row.status} /></span>
        <span className="col-span-3 flex flex-wrap gap-x-3 text-xs xl:hidden" style={{ color: T.inkSoft }}>
          {row.service_label && <span>{row.service_label}</span>}
          <span>Booking {numbered(row.inquiry_id)}</span><span>Invoice {numbered(row.invoice_number)}</span>
          <span>Created {shortDate(row.created_at)}</span><span>Sent {shortDate(row.sent_at)}</span><span>Signed {shortDate(row.signed_at)}</span>
        </span>
      </button>
      </div><DocumentQuickActions canDelete={row.status === "void"} onChanged={onChanged} type="contracts" id={row.id} email={row.client_email} canCopy={!["draft", "void", "declined", "superseded", "expired"].includes(row.status)} disabled={disabled} showToast={showToast} />
    </li>
  );
}

function ListHeader() {
  const cell = "text-[10px] font-black uppercase tracking-[0.14em]";
  const titles = ["Contract", "Client", "Service", "Booking", "Invoice", "Created", "Sent", "Signed"];
  return (
    <div className={`ml-11 hidden gap-x-4 px-4 pb-2 xl:grid ${WIDE_COLUMNS}`} style={{ color: T.inkFaint }}>
      {titles.map((title) => <span key={title} className={cell}>{title}</span>)}
      <span className={`${cell} text-right`}>Status</span>
    </div>
  );
}

export interface ContractDashboardProps {
  contracts: ContractSummary[];
  metrics: ContractMetrics;
  onOpen: (id: string) => void;
  onNew: () => void;
  onTemplates: () => void;
  onSettings: () => void;
  /** Opens the practice client: a rehearsal contract that only ever goes to the photographer. */
  onPractice: () => void;
  onChanged: () => void;
  showToast: (message: string, ok?: boolean) => void;
}

export function ContractDashboard({ contracts, metrics, onOpen, onNew, onTemplates, onSettings, onPractice, onChanged, showToast }: ContractDashboardProps) {
  const remembered = useRememberedView<{ filter: ContractFilter; query: string; sort: "newest" | "oldest" | "client" }>("contracts", { filter: "all", query: "", sort: "newest" }, { filter: CONTRACT_FILTERS.map(item => item.key), sort: ["newest", "oldest", "client"] });
  const { filter, query, sort } = remembered.view;
  const counts = useMemo(() => contractFilterCounts(contracts), [contracts]);
  const rows = useMemo(() => visibleContracts(contracts, filter, query, sort), [contracts, filter, query, sort]);
  const selection = useBulkSelection(rows, JSON.stringify([filter, query]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: T.amber }}>Client work</p>
          <h2 className="text-3xl" style={{ color: T.ink, fontFamily: T.display }}>Contracts</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={onSettings}>Contract settings</Button>
          <Button onClick={onTemplates}>Templates</Button>
          <Button onClick={onPractice}>Practice contract</Button>
          <Button kind="primary" onClick={onNew}>New contract</Button>
        </div>
      </div>
      <Metrics metrics={metrics} />
      <Panel className="!p-0">
        <SavedViews state={remembered} presets={[{ name: "Awaiting signature", value: { filter: "awaiting", query: "", sort: "oldest" } }, { name: "Needs your signature", value: { filter: "countersign", query: "", sort: "oldest" } }]} />
        <div className="flex flex-wrap gap-2 p-4">
          <input type="search" value={query} onChange={(event) => remembered.setView(current => ({ ...current, query: event.target.value }))} placeholder="Search number, client or email" aria-label="Search contracts"
            className={`${inputClass} md:max-w-xs`} style={inputStyle} />
          <select aria-label="Sort contracts" className={`${inputClass} !w-auto`} style={inputStyle} value={sort} onChange={event => remembered.setView(current => ({ ...current, sort: event.target.value as typeof sort }))}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="client">Client A–Z</option></select>
        </div>
        <div className="flex gap-1.5 overflow-x-auto px-4 pb-4" role="tablist" aria-label="Filter by status">
          {CONTRACT_FILTERS.map(({ key, label }) => (
            <button key={key} type="button" role="tab" aria-selected={filter === key} onClick={() => remembered.setView(current => ({ ...current, filter: key }))}
              className="whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold"
              style={filter === key ? { background: T.action, color: T.actionText } : { background: T.inset, color: T.inkSoft }}>
              {label} <span>{counts[key]}</span>
            </button>
          ))}
        </div>
        <BulkToolbar noun="contracts" visibleCount={rows.length} selection={selection} actions={contractBulkActions}
          label={row => `#${row.contract_number} · ${row.client_name || "No client"}`} onChanged={onChanged} showToast={showToast} />
        <ReminderReview type="contracts" selection={selection} eligible={row => !row.practice && ["sent", "viewed"].includes(row.status) && !row.signed_at} onChanged={onChanged} showToast={showToast} />
        <ListHeader />
        {rows.length ? <ul>{rows.map((row) => <Row key={row.id} onChanged={onChanged} showToast={showToast} row={row} onOpen={onOpen} checked={selection.has(row.id)} disabled={selection.busy} onSelect={() => selection.toggle(row.id)} />)}</ul> : (
          <p className="px-4 py-10 text-center text-sm" style={{ color: T.inkSoft, borderTop: `1px solid ${T.rowBorder}` }}>
            {contracts.length ? "No contracts match." : "No contracts yet. Start one from a booking, or a blank one."}
          </p>
        )}
      </Panel>
    </div>
  );
}
