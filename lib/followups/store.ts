import type { SupabaseClient } from "@supabase/supabase-js";
import { FOLLOWUP_TABLES as T, type FollowupPolicy, type FollowupRun, type PolicyInput, type FollowupKind } from "./types";
export function checked<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}
export async function loadPolicies(db: SupabaseClient): Promise<FollowupPolicy[]> {
  return checked(await db.from(T.policies).select("*").order("kind")) as FollowupPolicy[];
}
export async function savePolicy(db: SupabaseClient, input: PolicyInput) {
  checked(await db.rpc("configure_client_followup", { p_kind: input.kind, p_enabled: input.enabled, p_delay: input.delay_days, p_interval: input.interval_days, p_max: input.max_sends }));
}
export async function entityRuns(db: SupabaseClient, kind: FollowupKind, id: string): Promise<FollowupRun[]> {
  return checked(await db.from(T.runs).select("*").eq("kind", kind).eq("entity_id", id).order("sequence")) as FollowupRun[];
}
export async function recentRuns(db: SupabaseClient): Promise<FollowupRun[]> {
  return checked(await db.from(T.runs).select("*").order("claimed_at", { ascending: false }).limit(30)) as FollowupRun[];
}
export async function claimFollowup(db: SupabaseClient, policy: FollowupPolicy, id: string, createdAt: string, nextAt: string) {
  return checked(await db.rpc("claim_client_followup", {
    p_kind: policy.kind, p_entity: id, p_started: createdAt, p_due: nextAt, p_version: policy.updated_at,
  })) as string | null;
}
export async function finishFollowup(db: SupabaseClient, id: string, status: FollowupRun["status"], outcome: string) {
  checked(await db.from(T.runs).update({ status, outcome: outcome.slice(0, 300), finished_at: new Date().toISOString() }).eq("id", id).eq("status", "claimed"));
}
