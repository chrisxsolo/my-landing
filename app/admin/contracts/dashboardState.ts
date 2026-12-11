// The Contracts dashboard's filters and search as plain data and pure
// functions, so what a filter counts and what it lists can never differ.

import type { ContractSummary } from "@/lib/contracts/adminView";
import { AWAITING_SIGNATURE_STATUSES } from "@/lib/contracts/constants";

export type ContractFilter = "all" | "draft" | "awaiting" | "countersign" | "signed" | "declined" | "expired" | "void" | "superseded" | "practice";

export const CONTRACT_FILTERS: readonly { key: ContractFilter; label: string }[] = [
  { key: "all", label: "All" }, { key: "draft", label: "Draft" }, { key: "awaiting", label: "Awaiting signature" },
  { key: "countersign", label: "Needs your signature" }, { key: "signed", label: "Signed" }, { key: "declined", label: "Declined" },
  { key: "expired", label: "Expired" }, { key: "void", label: "Void" }, { key: "superseded", label: "Superseded" },
  { key: "practice", label: "Practice" },
];

/** Practice contracts are listed under Practice and nowhere else, so no other filter or count mixes them with real ones. */
function matchesFilter(row: ContractSummary, filter: ContractFilter): boolean {
  if (filter === "practice" || row.practice) return filter === "practice" && row.practice;
  if (filter === "all") return true;
  if (filter === "awaiting") return AWAITING_SIGNATURE_STATUSES.includes(row.status);
  if (filter === "countersign") return row.needs_countersignature;
  return row.status === filter;
}

function matchesQuery(row: ContractSummary, query: string): boolean {
  const needle = query.trim().toLowerCase().replace(/^#/, "");
  if (!needle) return true;
  return [String(row.contract_number), row.client_name, row.client_email].some((text) => text.toLowerCase().includes(needle));
}

export function visibleContracts(rows: readonly ContractSummary[], filter: ContractFilter, query: string, sort: "newest" | "oldest" | "client" = "newest"): ContractSummary[] {
  return rows.filter((row) => matchesFilter(row, filter) && matchesQuery(row, query)).sort((a, b) =>
    sort === "client" ? a.client_name.localeCompare(b.client_name) : sort === "oldest" ? a.created_at.localeCompare(b.created_at) : b.created_at.localeCompare(a.created_at));
}

export function contractFilterCounts(rows: readonly ContractSummary[]): Record<ContractFilter, number> {
  return Object.fromEntries(CONTRACT_FILTERS.map(({ key }) => [key, rows.filter((row) => matchesFilter(row, key)).length])) as Record<ContractFilter, number>;
}
