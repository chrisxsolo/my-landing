import type { SupabaseClient } from "@supabase/supabase-js";
import { GALLERY_TABLES as T, MEDIA_TTL_SECONDS } from "./constants";
import type { GalleryAccess } from "./access";
import { checked } from "./http";
import { GalleryError, uuid } from "./security";
import { getGalleryStorage } from "./storage";
import { safeDownloadFilename } from "./storage/keys";
import { allPhotos } from "./store";
import { authorizePhoto } from "./media";
import type { GalleryJob, GalleryPhoto, Resolution } from "./types";
export const BROWSER_ARCHIVE_PART_BYTES = 64 * 1024 * 1024;
export function downloadObject(photo: GalleryPhoto, resolution: Resolution) {
  if (resolution === "original")
    return { key: photo.original_key, filename: photo.original_filename, bytes: photo.size_bytes };
  if (!photo.derivatives.web) throw new GalleryError("Web download is not ready.", 409);
  return { key: photo.derivatives.web.key,
    filename: photo.original_filename.replace(/\.[^.]+$/, "") + ".jpg", bytes: photo.derivatives.web.bytes };
}
interface BrowserEntry { photo_id: string; filename: string; bytes: number }
export async function browserManifest(db: SupabaseClient, access: GalleryAccess, job: GalleryJob) {
  if (Array.isArray(job.result.entries)) return manifestResult(job, job.result.entries as BrowserEntry[]);
  const photos = new Map((await allPhotos(db, access.gallery.id)).filter(p => p.status === "ready" && !p.hidden).map(p => [p.id, p]));
  const used = new Set<string>();
  const entries = (job.payload.photo_ids ?? []).map(id => {
    const photo = photos.get(id);
    if (!photo) throw new GalleryError("A photograph changed. Prepare a new download.", 409);
    const object = downloadObject(photo, job.payload.resolution!);
    const original = safeDownloadFilename(object.filename);
    let filename = original;
    for (let count = 2; used.has(filename.toLowerCase()); count++) {
      const dot = original.lastIndexOf(".");
      filename = dot > 0 ? `${original.slice(0, dot)} (${count})${original.slice(dot)}` : `${original} (${count})`;
    }
    used.add(filename.toLowerCase());
    return { photo_id: id, filename, bytes: object.bytes };
  });
  checked(await db.from(T.jobs).update({ result: { mode: "browser", entries } }).eq("id", job.id).eq("status", "ready"));
  return manifestResult(job, entries);
}
function manifestResult(job: GalleryJob, entries: BrowserEntry[]) {
  return { mode: "browser" as const, job_id: job.id, id: job.id, status: "ready" as const,
    entries, part_limit_bytes: BROWSER_ARCHIVE_PART_BYTES, expires_at: job.expires_at };
}
export async function requireArchive(db: SupabaseClient, access: GalleryAccess, id: string) {
  uuid.parse(id);
  const job = checked(await db.from(T.jobs).select("*").eq("id", id)
    .eq("gallery_id", access.gallery.id).eq("kind", "zip").maybeSingle()) as GalleryJob | null;
  if (!job || (!access.admin && job.payload.admin)) throw new GalleryError("Download not found.", 404);
  if (access.gallery.status === "deleted" || access.gallery.purging_at || job.payload.revision !== access.gallery.revision ||
      (!access.admin && job.payload.access_version !== access.gallery.access_version))
    throw new GalleryError("Gallery changed. Prepare a new download.", 409);
  const g = access.gallery;
  if (!access.admin && (!g.downloads_enabled || !g.gallery_downloads ||
      (job.payload.resolution === "original" ? !g.original_downloads : !g.web_downloads)))
    throw new GalleryError("Downloads are disabled.", 403);
  if (job.status === "ready" && (!job.expires_at || Date.parse(job.expires_at) <= Date.now()))
    throw new GalleryError("Download expired. Prepare a new download.", 410);
  return job;
}
export async function browserArchivePhoto(db: SupabaseClient, access: GalleryAccess, jobId: string, photoId: string) {
  const job = await requireArchive(db, access, jobId);
  if (job.status !== "ready" || job.payload.mode !== "browser" || !job.payload.photo_ids?.includes(photoId))
    throw new GalleryError("Photograph is not part of this authorized download.", 403);
  const photo = await authorizePhoto(db, access.gallery, photoId);
  const object = downloadObject(photo, job.payload.resolution!);
  const manifest = await browserManifest(db, access, job);
  const entry = manifest.entries.find(e => e.photo_id === photoId)!;
  return { url: await getGalleryStorage().signGet(object.key, { filename: entry.filename, expiresIn: MEDIA_TTL_SECONDS }),
    bytes: entry.bytes, filename: entry.filename, expires_in: MEDIA_TTL_SECONDS };
}
