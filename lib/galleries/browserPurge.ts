import type { SupabaseClient } from "@supabase/supabase-js";
import { GALLERY_TABLES as T, UPLOAD_TTL_SECONDS } from "./constants";
import { getGalleryStorage } from "./storage";
import { checked } from "./http";
import { GalleryError } from "./security";
import type { Gallery } from "./types";
const BATCH_SIZE = 25;
async function abortUploads(db: SupabaseClient, gallery: Gallery) {
  const photos = checked(await db.from(T.photos).select("id,original_key,upload_id")
    .eq("gallery_id", gallery.id).not("upload_id", "is", null).limit(BATCH_SIZE)) ?? [];
  for (const photo of photos) {
    try { await getGalleryStorage().abortMultipart(photo.original_key, photo.upload_id); }
    catch (error) {
      const e = error as { code?: string; name?: string; $metadata?: { httpStatusCode?: number } };
      if (e.code !== "ENOENT" && e.name !== "NoSuchUpload" && e.$metadata?.httpStatusCode !== 404) throw error;
    }
    checked(await db.from(T.photos).update({ upload_id: null }).eq("id", photo.id).eq("upload_id", photo.upload_id));
  }
  return photos.length;
}
export async function continueBrowserPurge(db: SupabaseClient, gallery: Gallery) {
  if (gallery.status !== "deleted" || !gallery.purging_at)
    throw new GalleryError("Confirm permanent deletion after the recovery period first.", 409);
  const started = Date.now();
  const aborted = await abortUploads(db, gallery);
  const keys: string[] = [];
  const storage = getGalleryStorage();
  for await (const object of storage.list(`galleries/${gallery.id}/`)) {
    keys.push(object.key);
    if (keys.length === BATCH_SIZE || Date.now() - started > 8000) break;
  }
  for (let i = 0; i < keys.length; i += 4)
    await Promise.all(keys.slice(i, i + 4).map(key => storage.delete(key)));
  if (keys.length || aborted === BATCH_SIZE)
    return { status: "purging", deleted_count: keys.length };
  const remaining = Math.ceil((Date.parse(gallery.purging_at) + UPLOAD_TTL_SECONDS * 1000 - Date.now()) / 1000);
  if (remaining > 0) return { status: "waiting", deleted_count: 0, retry_after: remaining };
  const complete = checked(await db.rpc("gallery_finish_browser_purge", { p_gallery: gallery.id }));
  return { status: complete ? "complete" : "waiting", deleted_count: 0, ...(complete ? {} : { retry_after: 5 }) };
}
