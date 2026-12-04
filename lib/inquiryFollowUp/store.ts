// ─────────────────────────────────────────────────────────────────────────────
// Persistence for the follow-up worker, behind an interface so the rules can
// be tested against an in-memory double (tests/unit/inquiryFollowUp).
//
// The at-most-one guarantee lives in the database: unique (inquiry_id) and a
// unique idempotency_key. insertRow() reports a conflict as null instead of
// throwing, so a second worker racing the first simply finds nothing to do.
// ─────────────────────────────────────────────────────────────────────────────

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  FOLLOW_UPS_TABLE, FOLLOW_UP_INQUIRY_SELECT, FOLLOW_UP_SETTINGS_TABLE, FOLLOW_UP_STATUS, INQUIRIES_TABLE,
  type FollowUpInquiry, type FollowUpRow, type FollowUpSettings,
} from "./types";

const SETTINGS_ID = 1;
const UNIQUE_VIOLATION = "23505";
const MISSING_TABLE = /42P01|does not exist|schema cache/i;
/** Statuses a worker may still take a row from. */
const CLAIMABLE = [FOLLOW_UP_STATUS.WAITING, FOLLOW_UP_STATUS.NEEDS_REVIEW];

export type NewFollowUpRow = Pick<FollowUpRow,
  "inquiry_id" | "idempotency_key" | "first_reply_message_id" | "first_reply_thread_id"
  | "first_reply_at" | "recipient" | "due_at" | "status" | "reason" | "detail" | "approved_at">;

export type FollowUpStore = {
  getSettings(): Promise<FollowUpSettings>;
  saveSettings(patch: Partial<FollowUpSettings>): Promise<void>;
  /** Every inquiry created since the instant, newest first. */
  listInquiries(sinceIso: string): Promise<FollowUpInquiry[]>;
  getInquiry(id: number): Promise<FollowUpInquiry | null>;
  listRows(): Promise<FollowUpRow[]>;
  /** Null when a row for this inquiry already exists. */
  insertRow(row: NewFollowUpRow): Promise<FollowUpRow | null>;
  updateRow(id: string, patch: Partial<FollowUpRow>): Promise<void>;
  /** Atomically takes a row for drafting. False when another run holds it. */
  claimRow(id: string, token: string, nowIso: string, leaseCutoffIso: string): Promise<boolean>;
};

export const DISABLED_SETTINGS: FollowUpSettings = {
  enabled: false, enabled_at: null, last_run_at: null, last_run_summary: null,
};

/** True when the migration has not been applied yet. */
export function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  return !!error && MISSING_TABLE.test(`${error.code ?? ""} ${error.message ?? ""}`);
}

export function createFollowUpStore(supabase: SupabaseClient): FollowUpStore {
  return {
    async getSettings() {
      const { data, error } = await supabase.from(FOLLOW_UP_SETTINGS_TABLE)
        .select("enabled, enabled_at, last_run_at, last_run_summary").eq("id", SETTINGS_ID).maybeSingle();
      // No table means not deployed: read as OFF so a preview still works.
      if (isMissingTable(error)) return DISABLED_SETTINGS;
      if (error) throw error;
      return (data as FollowUpSettings | null) ?? DISABLED_SETTINGS;
    },
    async saveSettings(patch) {
      const { error } = await supabase.from(FOLLOW_UP_SETTINGS_TABLE).update(patch).eq("id", SETTINGS_ID);
      if (error) throw error;
    },
    async listInquiries(sinceIso) {
      const { data, error } = await supabase.from(INQUIRIES_TABLE).select(FOLLOW_UP_INQUIRY_SELECT)
        .gte("created_at", sinceIso).order("created_at", { ascending: false }).limit(2000)
        .returns<FollowUpInquiry[]>();
      if (error) throw error;
      return data ?? [];
    },
    async getInquiry(id) {
      const { data, error } = await supabase.from(INQUIRIES_TABLE).select(FOLLOW_UP_INQUIRY_SELECT)
        .eq("id", id).returns<FollowUpInquiry[]>().maybeSingle();
      if (error) throw error;
      return data ?? null;
    },
    async listRows() {
      const { data, error } = await supabase.from(FOLLOW_UPS_TABLE).select("*")
        .order("first_reply_at", { ascending: false }).limit(2000).returns<FollowUpRow[]>();
      if (isMissingTable(error)) return [];
      if (error) throw error;
      return data ?? [];
    },
    async insertRow(row) {
      const { data, error } = await supabase.from(FOLLOW_UPS_TABLE).insert(row).select("*").returns<FollowUpRow[]>().maybeSingle();
      if (error?.code === UNIQUE_VIOLATION) return null;
      if (error) throw error;
      return data ?? null;
    },
    async updateRow(id, patch) {
      const { error } = await supabase.from(FOLLOW_UPS_TABLE).update(patch).eq("id", id);
      if (error) throw error;
    },
    async claimRow(id, token, nowIso, leaseCutoffIso) {
      const { data, error } = await supabase.from(FOLLOW_UPS_TABLE)
        .update({ claim_token: token, claimed_at: nowIso })
        .eq("id", id).in("status", CLAIMABLE).is("gmail_draft_id", null)
        .or(`claimed_at.is.null,claimed_at.lt.${leaseCutoffIso}`)
        .select("id");
      if (error) throw error;
      return (data ?? []).length === 1;
    },
  };
}
