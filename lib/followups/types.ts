import { z } from "zod";
import { parseWallTime, resolveLocalTime } from "../contentPublishing/localTime";
export const FOLLOWUP_TABLES = { policies: "client_followup_policies", runs: "client_followup_runs" } as const;
export const FOLLOWUP_KINDS = ["unsigned_contract", "invoice_due", "gallery_expiring"] as const;
export type FollowupKind = typeof FOLLOWUP_KINDS[number];
export const FOLLOWUP_LABELS: Record<FollowupKind, string> = {
  unsigned_contract: "Unsigned contracts", invoice_due: "Due and overdue invoices", gallery_expiring: "Expiring galleries",
};
export const policyInput = z.object({
  kind: z.enum(FOLLOWUP_KINDS), enabled: z.boolean(), delay_days: z.number().int().min(0).max(30),
  interval_days: z.number().int().min(1).max(30), max_sends: z.number().int().min(1).max(5),
}).strict();
export type PolicyInput = z.infer<typeof policyInput>;
export interface FollowupPolicy extends PolicyInput { enabled_at: string | null; updated_at: string }
export interface FollowupRun {
  id: string; kind: FollowupKind; entity_id: string; sequence: number;
  status: "claimed" | "sent" | "skipped" | "uncertain"; claimed_at: string; finished_at: string | null; outcome: string | null;
}
export interface FollowupCandidate {
  kind: FollowupKind; id: string; label: string; createdAt: string; nextAt: string | null; problems: string[];
}
export interface FollowupPreview { policies: FollowupPolicy[]; candidates: FollowupCandidate[]; runs: FollowupRun[]; truncated: boolean; checkedAt: string }
export const DAY_MS = 86_400_000;
function invoiceTrigger(due: string, daysBefore: number): number {
  const day = new Date(Date.parse(due) - daysBefore * DAY_MS).toISOString().slice(0, 10);
  const wall = parseWallTime(`${day}T00:00`);
  if (!wall) return NaN;
  const result = resolveLocalTime(wall, "America/Los_Angeles");
  return result.kind === "ok" ? result.instant.getTime() : NaN;
}
/** Any incomplete send blocks later automatic sends, even after the claim ages. */
export function scheduleNext(policy: FollowupPolicy, anchor: string | null, runs: FollowupRun[], latestManual: string | null = null): string | null {
  if (!anchor || runs.some(run => run.status === "claimed" || run.status === "uncertain") || runs.length >= policy.max_sends) return null;
  const offset = policy.kind === "unsigned_contract" ? policy.delay_days : -policy.delay_days;
  const base = policy.kind === "invoice_due" ? invoiceTrigger(anchor, policy.delay_days) : Date.parse(anchor) + offset * DAY_MS;
  const previous = runs.reduce((last, run) => Math.max(last, Date.parse(run.finished_at ?? run.claimed_at)), latestManual ? Date.parse(latestManual) : 0);
  const next = Math.max(base, previous ? previous + policy.interval_days * DAY_MS : 0);
  return Number.isFinite(next) ? new Date(next).toISOString() : null;
}
