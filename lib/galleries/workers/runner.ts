import type { SupabaseClient } from "@supabase/supabase-js";
import type { GalleryJob } from "../types";
import type { GalleryStorage } from "../storage/types";
import { PermanentGalleryError } from "./image";
import {
  processPhotoJob,
  processZipJob,
  processPurgeJob,
  type JobContext,
} from "./jobs";
import { createJobLease, LostGalleryLease } from "./lease";
export { LostGalleryLease } from "./lease";
export async function runGalleryJob(
  db: SupabaseClient,
  storage: GalleryStorage,
  job: GalleryJob,
  maxZipBytes = 2 * 1024 ** 3,
) {
  const lease = createJobLease(db, job);
  let completionRequested = false;
  const createdKeys: string[] = [];
  try {
    const context: JobContext = {
      db,
      storage,
      job,
      checkLease: lease.check,
      progress: lease.progress,
      createdKeys,
      maxZipBytes,
    };
    const result = await executeJob(context);
    lease.check();
    completionRequested = true;
    const { data, error } = await db.rpc("gallery_finish_job", {
      p_id: job.id,
      p_token: job.lease_token,
      p_status: "ready",
      p_result: result,
      p_error: null,
    });
    if (error) throw error;
    if (data !== true) {
      completionRequested = false;
      throw new LostGalleryLease(
        "Completion rejected because lease expired or gallery changed",
      );
    }
  } catch (error) {
    console.error(`[gallery worker] Job ${job.id} failed`, error);
    if (!completionRequested) await cleanup(storage, createdKeys);
    if (
      !completionRequested &&
      !(error instanceof LostGalleryLease) &&
      !lease.isLost()
    )
      await recordFailure(db, job, error);
  } finally {
    await lease.stop();
  }
}
async function executeJob(c: JobContext) {
  if (c.job.kind === "process") return processPhotoJob(c);
  if (c.job.kind === "zip") return processZipJob(c);
  return processPurgeJob(c);
}
async function recordFailure(
  db: SupabaseClient,
  job: GalleryJob,
  error: unknown,
) {
  const status =
    error instanceof PermanentGalleryError || job.attempts >= 3
      ? "failed"
      : "queued";
  const message =
    error instanceof Error ? error.message : "Gallery processing failed";
  const { error: finishError } = await db.rpc("gallery_finish_job", {
    p_id: job.id,
    p_token: job.lease_token,
    p_status: status,
    p_result: {},
    p_error: message.slice(0, 500),
  });
  if (finishError)
    console.error("[gallery worker] Failed to record job error", finishError);
}
async function cleanup(storage: GalleryStorage, keys: string[]) {
  for (const key of keys)
    try {
      await storage.delete(key);
    } catch (e) {
      console.error("[gallery worker] Temporary object cleanup failed", key, e);
    }
}
export async function claimGalleryJob(db: SupabaseClient, worker: string) {
  const { data, error } = await db.rpc("gallery_claim_job", {
    p_worker: worker,
  });
  if (error) throw error;
  return (Array.isArray(data) ? data[0] : data) as GalleryJob | undefined;
}
