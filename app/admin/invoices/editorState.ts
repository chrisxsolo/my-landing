// The invoice editor's form, as plain data and pure functions: what the
// screen holds, how a line or a payment is added, moved or removed, and how
// the payment schedule follows the total. No React here, so every rule is
// tested on its own (tests/unit/invoices/editorState.test.ts).

import { addCalendarDays } from "@/lib/invoices/deadlinePresets";
import { DEFAULT_RETAINER_DUE_DAYS } from "@/lib/invoices/constants";
import type { InvoiceSummary } from "@/lib/invoices/adminView";
import type { InvoiceDisplayStatus } from "@/lib/invoices/constants";
import { computeInvoiceTotals } from "@/lib/invoices/money";
import {
  evenInstallments, fullPaymentSchedule, rebalanceSchedule, retainerCents, retainerSchedule, scheduleDifferenceCents, type ScheduleLine,
} from "@/lib/invoices/schedule";
import type { InvoiceFieldsInput, InvoiceItemInput, InvoiceRecord, InvoiceScheduleInput } from "@/lib/invoices/types";

export interface EditorForm {
  fields: InvoiceFieldsInput;
  items: InvoiceItemInput[];
  schedule: InvoiceScheduleInput[];
}

const FIELD_KEYS = [
  "inquiry_id", "client_session_id", "client_name", "client_email", "client_phone", "service_key", "service_label", "session_date",
  "session_time", "location", "city", "county", "issue_date", "due_date", "notes", "internal_notes", "tax_rate_bps", "review_reasons",
] as const satisfies readonly (keyof InvoiceFieldsInput)[];

/** The editable part of a stored invoice. */
export function formFromRecord(record: InvoiceRecord): EditorForm {
  const fields = Object.fromEntries(FIELD_KEYS.map((key) => [key, record.invoice[key]])) as InvoiceFieldsInput;
  return {
    fields,
    items: record.items.map(({ kind, catalog_key, name, description, quantity, unit_cents }) => ({ kind, catalog_key, name, description, quantity, unit_cents })),
    schedule: record.schedule.map(({ kind, label, amount_cents, due_date }) => ({ kind, label, amount_cents, due_date })),
  };
}

export function formsDiffer(a: EditorForm, b: EditorForm): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}

export function totalOf(form: EditorForm): number {
  return computeInvoiceTotals(form.items, form.fields.tax_rate_bps).totalCents;
}

/** True when the schedule is the untouched default: retainer then balance at the booking policy's split. */
function isDefaultSplit(schedule: readonly ScheduleLine[], totalCents: number): boolean {
  return schedule.length === 2 && schedule[0].kind === "retainer" && schedule[1].kind === "balance" && schedule[0].amount_cents === retainerCents(totalCents);
}

/**
 * The schedule after the total changed. A schedule that added up before is
 * kept adding up: the default split is re-split, anything set by hand has
 * the difference put on its last payment. A schedule that was already off is
 * left for the photographer.
 */
export function scheduleFollowingTotal(schedule: readonly ScheduleLine[], previousTotal: number, nextTotal: number): ScheduleLine[] {
  if (previousTotal === nextTotal || !schedule.length || scheduleDifferenceCents(schedule, previousTotal) !== 0) return [...schedule];
  if (isDefaultSplit(schedule, previousTotal)) {
    const resplit = retainerSchedule(nextTotal, { retainerDue: schedule[0].due_date, balanceDue: schedule[1].due_date });
    return resplit.length === 2 ? resplit : [...schedule];
  }
  return rebalanceSchedule(schedule, nextTotal) ?? [...schedule];
}

/** Replaces the lines (or the tax rate) and lets the schedule follow the new total. */
export function withItems(form: EditorForm, items: InvoiceItemInput[], taxRateBps: number = form.fields.tax_rate_bps): EditorForm {
  const next = { ...form, items, fields: { ...form.fields, tax_rate_bps: taxRateBps } };
  const schedule = !form.schedule.length && totalOf(form) === 0
    ? presetSchedule(next, "retainer")
    : scheduleFollowingTotal(form.schedule, totalOf(form), totalOf(next));
  return { ...next, schedule };
}

/** Add a payment by splitting the remaining balance, keeping earlier agreements intact. */
export function addPayment(form: EditorForm): InvoiceScheduleInput[] {
  const last = form.schedule.at(-1);
  if (!last || last.amount_cents < 2) return form.schedule;
  const amount = Math.ceil(last.amount_cents / 2);
  return [...form.schedule.slice(0, -1),
    { kind: "installment", label: `Payment ${form.schedule.length}`, amount_cents: amount, due_date: form.schedule[0].due_date },
    { ...last, kind: "balance", label: "Remaining balance", amount_cents: last.amount_cents - amount }];
}

/** Session changes follow the existing automatic deadline; explicit deadlines remain yours. */
export function withFields(form: EditorForm, patch: Partial<InvoiceFieldsInput>): EditorForm {
  const followsSession = !form.fields.due_date || form.fields.due_date === form.fields.session_date;
  const due = patch.due_date !== undefined ? patch.due_date
    : patch.session_date !== undefined && followsSession ? patch.session_date : form.fields.due_date;
  const fields = { ...form.fields, ...patch, due_date: due };
  const standard = addCalendarDays(form.fields.issue_date, DEFAULT_RETAINER_DUE_DAYS);
  const oldFirst = form.fields.due_date && form.fields.due_date < standard ? form.fields.due_date : standard;
  const syncDates = patch.due_date !== undefined || due !== form.fields.due_date;
  const schedule = !syncDates ? form.schedule : form.schedule.map((row, index) => {
    if (index === form.schedule.length - 1) {
      const followsFinal = row.due_date === null || row.due_date === form.fields.due_date;
      return patch.due_date !== undefined || followsFinal ? { ...row, due_date: due } : row;
    }
    if (index === 0 && row.due_date === oldFirst) return { ...row, due_date: due && due < standard ? due : standard };
    return row;
  });
  const next = { ...form, fields: { ...fields, tax_rate_bps: form.fields.tax_rate_bps }, schedule };
  return withItems(next, form.items, fields.tax_rate_bps);
}

/** Editing an earlier amount keeps the remaining balance in step. */
export function editPayment(form: EditorForm, index: number, patch: Partial<InvoiceScheduleInput>): InvoiceScheduleInput[] {
  const updated = replaceAt(form.schedule, index, { ...form.schedule[index], ...patch });
  if (patch.amount_cents === undefined || index === updated.length - 1) return updated;
  return rebalanceSchedule(updated, totalOf(form)) ?? updated;
}

export function replaceAt<T>(list: readonly T[], index: number, value: T): T[] {
  return list.map((entry, at) => (at === index ? value : entry));
}

export function removeAt<T>(list: readonly T[], index: number): T[] {
  return list.filter((_, at) => at !== index);
}

/** Moves one entry up (-1) or down (+1); a move off either end changes nothing. */
export function moveBy<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return [...list];
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export const NEW_LINES: Readonly<Record<"custom" | "discount" | "travel", InvoiceItemInput>> = {
  custom: { kind: "custom", catalog_key: "", name: "", description: "", quantity: 1, unit_cents: 0 },
  discount: { kind: "discount", catalog_key: "", name: "Discount", description: "", quantity: 1, unit_cents: 0 },
  travel: { kind: "travel", catalog_key: "", name: "Travel Fee", description: "", quantity: 1, unit_cents: 0 },
};

export type SchedulePreset = "retainer" | "full" | "two" | "three";

/** A fresh schedule for the current total, keeping the first and last due dates already chosen. */
export function presetSchedule(form: EditorForm, preset: SchedulePreset): ScheduleLine[] {
  const total = totalOf(form);
  const last = form.fields.due_date ?? form.fields.session_date ?? form.schedule.at(-1)?.due_date ?? null;
  const standard = addCalendarDays(form.fields.issue_date, DEFAULT_RETAINER_DUE_DAYS);
  const first = form.schedule.length > 1 ? form.schedule[0].due_date : last && last < standard ? last : standard;
  if (preset === "retainer") return retainerSchedule(total, { retainerDue: first, balanceDue: last });
  if (preset === "full") return fullPaymentSchedule(total, last);
  return preset === "two" ? evenInstallments(total, 2, [first, last]) : evenInstallments(total, 3, [first, null, last]);
}

/** A payment as a share of the invoice total, to two decimals ("" when there is no total to share). */
export function percentOfTotal(amountCents: number, totalCents: number): string {
  if (totalCents <= 0) return "";
  return String(Math.round((amountCents / totalCents) * 10_000) / 100);
}

/** The whole-cent amount for a typed share of the total; null when the share is not a number from 0 to 100. */
export function centsForPercent(typed: string, totalCents: number): number | null {
  const percent = Number(typed);
  if (typed.trim() === "" || !Number.isFinite(percent) || percent < 0 || percent > 100) return null;
  return Math.round((totalCents * percent) / 100);
}

export const NEW_PAYMENT: InvoiceScheduleInput = { kind: "installment", label: "Payment", amount_cents: 0, due_date: null };

// ── Dashboard ────────────────────────────────────────────────────────────────

export type DashboardFilter = "all" | "unpaid" | "reported" | "practice" | InvoiceDisplayStatus;
export type DashboardSort = "newest" | "due" | "outstanding" | "client";

export const DASHBOARD_FILTERS: readonly { key: DashboardFilter; label: string }[] = [
  { key: "all", label: "All" }, { key: "draft", label: "Draft" }, { key: "sent", label: "Sent" }, { key: "viewed", label: "Viewed" },
  { key: "unpaid", label: "Unpaid" }, { key: "partially_paid", label: "Partially paid" }, { key: "paid", label: "Paid" },
  { key: "overdue", label: "Overdue" }, { key: "void", label: "Void" }, { key: "reported", label: "Payment reported" },
  { key: "practice", label: "Practice" },
];

/** Practice invoices are listed under Practice and nowhere else, so no other filter or count mixes them with real ones. */
function matchesFilter(row: InvoiceSummary, filter: DashboardFilter): boolean {
  if (filter === "practice" || row.practice) return filter === "practice" && row.practice;
  if (filter === "all") return true;
  if (filter === "reported") return row.pendingReports > 0;
  return filter === "unpaid" ? row.unpaid : row.status === filter;
}

function matchesQuery(row: InvoiceSummary, query: string): boolean {
  const needle = query.trim().toLowerCase().replace(/^#/, "");
  if (!needle) return true;
  return [String(row.number), row.clientName, row.clientEmail, row.serviceLabel].some((text) => text.toLowerCase().includes(needle));
}

const SORTERS: Record<DashboardSort, (a: InvoiceSummary, b: InvoiceSummary) => number> = {
  newest: (a, b) => b.number - a.number,
  // Invoices with nothing due sort after every dated one.
  due: (a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || b.number - a.number,
  outstanding: (a, b) => b.outstandingCents - a.outstandingCents || b.number - a.number,
  client: (a, b) => a.clientName.localeCompare(b.clientName) || b.number - a.number,
};

export function visibleInvoices(rows: readonly InvoiceSummary[], filter: DashboardFilter, query: string, sort: DashboardSort): InvoiceSummary[] {
  return rows.filter((row) => matchesFilter(row, filter) && matchesQuery(row, query)).sort(SORTERS[sort]);
}

export function filterCounts(rows: readonly InvoiceSummary[]): Record<DashboardFilter, number> {
  return Object.fromEntries(DASHBOARD_FILTERS.map(({ key }) => [key, rows.filter((row) => matchesFilter(row, key)).length])) as Record<DashboardFilter, number>;
}
