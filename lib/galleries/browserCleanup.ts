import type { SupabaseClient } from "@supabase/supabase-js";
import { GALLERY_TABLES as T } from "./constants";
import { checked } from "./http";
import { getGalleryStorage, derivativeKey, type GalleryStorage } from "./storage";
import { DERIVATIVE_KINDS } from "./browserDerivativeSchema";
import type { GalleryPhoto } from "./types";
export const BROWSER_CLEANUP_TABLE = "gallery_browser_cleanup";
const DELETE_LIMIT = 25;
const RECORD_LIMIT = 10;
const RECHECK_MS = 15 * 60 * 1000;
interface CleanupRecord {
  id: string;
  kind: "attempt" | "purged_prefix";
  gallery_id: string;
  photo_id: string | null;
  attempt_id: string | null;
  keys: string[];
}
async function retiredKeys(db: SupabaseClient, record: CleanupRecord) {
  const photo = checked(await db.from(T.photos).select("derivatives,browser_attempt")
    .eq("gallery_id", record.gallery_id).eq("id", record.photo_id).maybeSingle()) as Pick<GalleryPhoto, "derivatives" | "browser_attempt"> | null;
  const referenced = new Set([
    ...Object.values(photo?.derivatives ?? {}).map(d => d?.key),
    ...Object.values(photo?.browser_attempt?.derivatives ?? {}).map(d => d.key),
  ]);
  return record.keys.filter(key => {
    // Only immutable, server-generated derivative keys can be retired individually.
    const version = key.match(/\/v(\d+)\//)?.[1];
    return version && DERIVATIVE_KINDS.some(kind =>
      key === derivativeKey(record.gallery_id, record.photo_id!, Number(version), kind, record.attempt_id!)) && !referenced.has(key);
  });
}
async function purgeKeys(db: SupabaseClient, storage: GalleryStorage, record: CleanupRecord, limit: number) {
  const gallery = checked(await db.from(T.galleries).select("id").eq("id", record.gallery_id).maybeSingle());
  if (gallery) return [];
  const prefix = `galleries/${record.gallery_id}/`;
  const keys: string[] = [];
  for await (const object of storage.list(prefix)) {
    if (object.key.startsWith(prefix)) keys.push(object.key);
    if (keys.length >= limit) break;
  }
  return keys;
}
async function sweepRecord(db: SupabaseClient, storage: GalleryStorage, record: CleanupRecord, budget: number) {
  const keys = record.kind === "attempt" ? (await retiredKeys(db, record)).slice(0, budget)
    : await purgeKeys(db, storage, record, budget);
  let deleted = 0;
  for (let offset = 0; offset < keys.length; offset += 4) {
    const removed = await Promise.all(keys.slice(offset, offset + 4).map(async key => {
      if (!(await storage.head(key))) return 0;
      await storage.delete(key);
      return 1;
    }));
    deleted += removed.reduce<number>((sum, value) => sum + value, 0);
  }
  const more = keys.length === budget;
  const now = Date.now();
  checked(await db.from(BROWSER_CLEANUP_TABLE).update({ last_checked_at: new Date(now).toISOString(),
    next_check_at: new Date(now + (more ? 0 : RECHECK_MS)).toISOString() }).eq("id", record.id));
  return { deleted, examined: keys.length };
}
export async function cleanupBrowserFiles(db: SupabaseClient, storage = getGalleryStorage()) {
  checked(await db.rpc("gallery_retire_expired_browser_attempts"));
  const now = new Date().toISOString();
  const records = checked(await db.from(BROWSER_CLEANUP_TABLE).select("*")
    .lte("not_before", now).lte("next_check_at", now).order("next_check_at").order("id").limit(RECORD_LIMIT)) as CleanupRecord[];
  let deleted_count = 0;
  let examined = 0;
  let checked_records = 0;
  const deadline = Date.now() + 8000;
  for (const record of records) {
    // All four attempt keys fit in one sweep; avoid starving a partial manifest.
    if (DELETE_LIMIT - examined < 4 || Date.now() >= deadline) break;
    const result = await sweepRecord(db, storage, record, DELETE_LIMIT - examined);
    deleted_count += result.deleted;
    examined += result.examined;
    checked_records++;
  }
  const count = await db.from(BROWSER_CLEANUP_TABLE).select("id", { count: "exact", head: true })
    .lte("not_before", new Date().toISOString()).lte("next_check_at", new Date().toISOString());
  checked(count);
  return { deleted_count, remaining: count.count ?? 0, checked_records };
}
