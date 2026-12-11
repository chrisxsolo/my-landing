// Content Engine run queue health: how many runs are waiting, working,
// stalled or failed, and the most recent failures with their error, so a
// failed background run is visible on the dashboard instead of only inside
// its own session page.
import { fetchAllPages } from "@/lib/supabasePaging";
import type { SupabaseClient } from "@supabase/supabase-js";

export const JOBS_TABLE = "content_engine_jobs";
const JOB_HEALTH_COLUMNS = "id,photography_session_id,status,attempts,last_error,lease_expires_at,updated_at,finished_at";
const RECENT_FAILURES = 5;
/** Failures older than this have been seen and are not "recent". */
const FAILURE_LOOKBACK_MS = 30 * 24 * 60 * 60 * 1000;
/** A queued run waiting longer than this means the worker is not ticking. */
export const QUEUED_TOO_LONG_MS = 6 * 60 * 60 * 1000;

export type JobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";

export interface JobRow {
  id: string;
  photography_session_id: string;
  status: JobStatus;
  attempts: number;
  last_error: string | null;
  lease_expires_at: string | null;
  updated_at: string;
  finished_at: string | null;
}

export interface JobFailureDto {
  jobId: string;
  sessionId: string;
  error: string | null;
  attempts: number;
  at: string;
}

export interface JobsHealthDto {
  failed?: number;
  lastSuccess?: string | null;
  oldestQueued?: string | null;
  queued: number;
  running: number;
  /** Running with an expired lease: the worker died; the next tick reclaims it. */
  stalled: number;
  /** Queued for longer than QUEUED_TOO_LONG_MS. */
  waitingTooLong: number;
  recentFailures: JobFailureDto[];
  lastActivity: string | null;
}

const ms = (iso: string | null) => (iso ? new Date(iso).getTime() : Number.NaN);

/** Pure: rows newest first. */
export function jobsHealthFrom(rows: readonly JobRow[], now = Date.now()): JobsHealthDto {
  const live = (status: JobStatus) => rows.filter((r) => r.status === status);
  const running = live("running");
  const queued = live("queued");
  const failures = live("failed").filter((r) => now - ms(r.finished_at ?? r.updated_at) <= FAILURE_LOOKBACK_MS);
  const recentFailures = failures
    .slice(0, RECENT_FAILURES)
    .map((r) => ({
      jobId: r.id, sessionId: r.photography_session_id, error: failureCategory(r.last_error),
      attempts: r.attempts, at: r.finished_at ?? r.updated_at,
    }));
  return {
    failed: failures.length,
    oldestQueued: queued.at(-1)?.updated_at ?? null,
    lastSuccess: live("succeeded")[0]?.finished_at ?? null,
    queued: queued.length,
    running: running.length,
    stalled: running.filter((r) => ms(r.lease_expires_at) <= now).length,
    waitingTooLong: queued.filter((r) => now - ms(r.updated_at) > QUEUED_TOO_LONG_MS).length,
    recentFailures,
    lastActivity: rows[0]?.updated_at ?? null,
  };
}

// Never echo an arbitrary upstream message in the dashboard or its response.
function failureCategory(reason: string | null) {
  if (!reason) return null;
  if (/timeout|timed out/i.test(reason)) return "model timeout";
  if (/rate limit|429/i.test(reason)) return "provider rate limit";
  return "Review the content run";
}

export async function loadJobsHealth(client: SupabaseClient): Promise<JobsHealthDto> {
  const now = Date.now();
  const cutoff = new Date(now - FAILURE_LOOKBACK_MS).toISOString();
  const [active, failed, last, success] = await Promise.all([
    fetchAllPages<JobRow>((from, to) => client.from(JOBS_TABLE).select(JOB_HEALTH_COLUMNS)
      .in("status", ["queued", "running"]).order("id").range(from, to), "active runs"),
    fetchAllPages<JobRow>((from, to) => client.from(JOBS_TABLE).select(JOB_HEALTH_COLUMNS)
      .eq("status", "failed").gte("updated_at", cutoff).order("id").range(from, to), "failed runs"),
    client.from(JOBS_TABLE).select("updated_at").order("updated_at", { ascending: false }).limit(1),
    client.from(JOBS_TABLE).select("finished_at").eq("status", "succeeded").order("finished_at", { ascending: false }).limit(1),
  ]);
  if (last.error || success.error) throw Error("Could not read content run history");
  const rows = [...active, ...failed].sort((a,b) => ms(b.updated_at) - ms(a.updated_at));
  return {
    ...jobsHealthFrom(rows, now),
    lastActivity: last.data?.[0]?.updated_at ?? null,
    lastSuccess: success.data?.[0]?.finished_at ?? null,
  };
}
