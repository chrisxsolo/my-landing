// Client calls for /admin/follow-ups. Every request goes to the admin-only
// route; nothing here talks to Gmail or Supabase directly.
import type { FollowUpRow, FollowUpSettings } from "@/lib/inquiryFollowUp/types";
import type { RunSummary } from "@/lib/inquiryFollowUp/run";
import type { FollowUpSummary } from "@/lib/inquiryFollowUp/summary";

const ENDPOINT = "/api/admin/inquiry-follow-ups";
const WORKER_ENDPOINT = "/api/inquiry-follow-ups/worker";

export type QueueRow = FollowUpRow & {
  inquiry: { id: number; name: string; email: string; session_type: string | null } | null;
  gmail_url: string | null;
};

export type QueueResponse = {
  settings: FollowUpSettings;
  gmail: { connected: boolean; canDraft: boolean; email: string | null };
  rows: QueueRow[];
};

async function parse<T>(res: Response): Promise<T> {
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json;
}

export const fetchQueue = async (): Promise<QueueResponse> =>
  parse<QueueResponse>(await fetch(ENDPOINT, { cache: "no-store" }));

export const fetchFollowUpSummary = async (): Promise<FollowUpSummary> =>
  parse<FollowUpSummary>(await fetch(`${ENDPOINT}?summary=1`, { cache: "no-store" }));

export const fetchPreview = async (): Promise<RunSummary> =>
  (await parse<{ summary: RunSummary }>(await fetch(`${ENDPOINT}?preview=1`, { cache: "no-store" }))).summary;

export const patchFollowUps = async (body: Record<string, unknown>): Promise<{ ok: boolean; summary?: RunSummary }> =>
  parse(await fetch(ENDPOINT, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));

export const runWorkerNow = async (): Promise<RunSummary> =>
  parse<RunSummary>(await fetch(WORKER_ENDPOINT, { method: "POST" }));
