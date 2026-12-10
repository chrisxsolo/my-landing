import type { SupabaseClient } from "@supabase/supabase-js";
import type { GalleryStorage } from "./storage";
import { GALLERY_TABLES as T, MEDIA_TTL_SECONDS } from "./constants";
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
export async function referencedKeys(db: SupabaseClient) {
  const keys = new Set<string>();
  for (let offset = 0; ; offset += 500) {
    const rows = checked(
      await db
        .from(T.photos)
        .select("original_key,derivatives,browser_attempt")
        .order("id")
        .range(offset, offset + 499),
    ) as Pick<GalleryPhoto, "original_key" | "derivatives" | "browser_attempt">[];
    for (const p of rows) {
      keys.add(p.original_key);
      for (const d of Object.values(p.derivatives)) if (d) keys.add(d.key);
      for (const d of Object.values(p.browser_attempt?.derivatives ?? {})) keys.add(d.key);
    }
    if (rows.length < 500) break;
  }
  for (let offset = 0; ; offset += 500) {
    const rows = checked(
      await db
        .from(T.jobs)
        .select("result")
        .order("id")
        .range(offset, offset + 499),
    ) as Pick<GalleryJob, "result">[];
    for (const j of rows)
      for (const part of j.result.parts ?? []) keys.add(part.key);
    if (rows.length < 500) break;
  }
  return keys;
}
/** Read-only inventory. Candidate keys may belong to active uploads or workers. */
export async function auditGalleryObjects(
  db: SupabaseClient,
  storage: GalleryStorage,
) {
  const referenced = await referencedKeys(db);
  const unreferenced: { key: string; bytes: number }[] = [];
  let objectCount = 0;
  let bytes = 0;
  for await (const object of storage.list("galleries/")) {
    objectCount++;
    bytes += object.bytes;
    if (!referenced.has(object.key))
      unreferenced.push({ key: object.key, bytes: object.bytes });
  }
  return {
    objectCount,
    bytes,
    unreferenced,
    note: "Candidates only. Do not remove originals or active worker outputs. Compare a second inventory after all jobs and uploads are idle.",
  };
}
