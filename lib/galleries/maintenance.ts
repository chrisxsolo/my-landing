import type { SupabaseClient } from "@supabase/supabase-js";
import type { GalleryStorage } from "./storage";
import { GALLERY_TABLES as T, MEDIA_TTL_SECONDS } from "./constants";
import { fetchAllPages } from "../supabasePaging";
import { checked } from "./http";
import type { GalleryPhoto, GalleryJob } from "./types";

/** Only temporary ZIPs whose last possible signed URL has expired are removed. */
export async function expireGalleryArchives(
  db: SupabaseClient,
  storage: GalleryStorage,
  now = Date.now(),
) {
  const cutoff = new Date(now - MEDIA_TTL_SECONDS * 1000).toISOString();
  const jobs = checked(
    await db
      .from(T.jobs)
      .select("*")
      .eq("kind", "zip")
      .eq("status", "ready")
      .lt("expires_at", cutoff)
      .not("result->parts", "is", null)
      .limit(100),
  ) as GalleryJob[];
  let removed = 0;
  for (const job of jobs) {
    for (const part of job.result.parts ?? []) {
      await storage.delete(part.key);
      removed++;
    }
    checked(
      await db
        .from(T.jobs)
        .update({ result: { expired: true } })
        .eq("id", job.id)
        .eq("status", "ready")
        .lt("expires_at", cutoff),
    );
  }
  return removed;
}
function inventory() {
  return {
    expected: new Map<string, number | null>(),
    failedPhotos: [] as string[], expiredAttempts: [] as string[],
    expiredArchives: [] as string[], stalledJobs: [] as string[],
  };
}

async function collectReferences(db: SupabaseClient, now: number) {
  const report = inventory();
  const photos = await fetchAllPages<GalleryPhoto>((from, to) =>
    db.from(T.photos).select("id,original_key,size_bytes,status,uploaded_at,derivatives,browser_attempt")
      .order("id").range(from, to), "gallery photos", 500);
  for (const photo of photos) {
    const committed = photo.uploaded_at || photo.status === "ready" || photo.status === "processing";
    report.expected.set(photo.original_key, committed ? photo.size_bytes : null);
    if (photo.status === "failed") report.failedPhotos.push(photo.id);
    for (const item of Object.values(photo.derivatives)) {
      if (item) report.expected.set(item.key, item.bytes);
    }
    const attempt = photo.browser_attempt;
    if (!attempt) continue;
    if (Date.parse(attempt.expires_at) <= now) report.expiredAttempts.push(photo.id);
    for (const item of Object.values(attempt.derivatives)) {
      if (!report.expected.has(item.key)) report.expected.set(item.key, null);
    }
  }

  const jobs = await fetchAllPages<GalleryJob>((from, to) =>
    db.from(T.jobs).select("id,result,expires_at,status,lease_until")
      .order("id").range(from, to), "gallery jobs", 500);
  for (const job of jobs) {
    if (job.status === "running" && job.lease_until && Date.parse(job.lease_until) <= now) {
      report.stalledJobs.push(job.id);
    }
    if (!job.result.parts?.length) continue;
    const expired = !!job.expires_at && Date.parse(job.expires_at) <= now;
    if (expired) report.expiredArchives.push(job.id);
    for (const part of job.result.parts) report.expected.set(part.key, expired ? null : part.bytes);
  }
  return report;
}

export async function referencedKeys(db: SupabaseClient) {
  return new Set((await collectReferences(db, Date.now())).expected.keys());
}

/** A size match alone does not verify a checksum. Never delete based on this snapshot. */
export async function auditGalleryObjects(db: SupabaseClient, storage: Pick<GalleryStorage, "list">) {
  const { expected, ...health } = await collectReferences(db, Date.now());
  const unreferenced: { key: string; bytes: number }[] = [];
  const mismatched: { key: string; expected: number; actual: number }[] = [];
  let objectCount = 0;
  let bytes = 0;
  for await (const { key, bytes: actual } of storage.list("galleries/")) {
    objectCount++;
    bytes += actual;
    const size = expected.get(key);
    if (size === undefined) unreferenced.push({ key, bytes: actual });
    else if (size !== null && size !== actual) mismatched.push({ key, expected: size, actual });
    expected.delete(key);
  }
  return {
    objectCount, bytes, unreferenced, mismatched, ...health,
    missing: [...expected].filter(([, size]) => size !== null).map(([key]) => key),
    note: "Candidates only. Do not remove originals or active worker outputs. Compare a second inventory after all jobs and uploads are idle.",
  };
}
