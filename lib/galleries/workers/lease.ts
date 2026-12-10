import type { SupabaseClient } from "@supabase/supabase-js";
import type { GalleryJob } from "../types";
const HEARTBEAT_MS = 30000;
export class LostGalleryLease extends Error {}
export function createJobLease(db: SupabaseClient, job: GalleryJob) {
  if (!job.lease_token) throw new LostGalleryLease("Job has no lease token");
  let lost = false;
  let heartbeat: Promise<void> | undefined;
  const check = () => {
    if (lost) throw new LostGalleryLease("Job lease was lost");
  };
  async function renew() {
    try {
      const { data, error } = await db.rpc("gallery_heartbeat_job", {
        p_id: job.id,
        p_token: job.lease_token,
      });
      if (error || data !== true) lost = true;
    } catch (e) {
      console.error("[gallery worker] Heartbeat failed", e);
      lost = true;
    }
  }
  const timer = setInterval(() => {
    if (!heartbeat)
      heartbeat = renew().finally(() => {
        heartbeat = undefined;
      });
  }, HEARTBEAT_MS);
  async function progress(value: number) {
    check();
    const { data, error } = await db.rpc("gallery_job_progress", {
      p_id: job.id,
      p_token: job.lease_token,
      p_progress: value,
    });
    if (error) throw error;
    if (data !== true) {
      lost = true;
      check();
    }
  }
  return {
    check,
    progress,
    isLost: () => lost,
    stop: async () => {
      clearInterval(timer);
      await heartbeat;
    },
  };
}
