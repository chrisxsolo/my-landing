import type { SupabaseClient } from "@supabase/supabase-js";
import { mkdtemp, rm } from "node:fs/promises";
import { createWriteStream, createReadStream } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { GalleryStorage } from "../storage/types";
import { derivativeKey, zipKey } from "../storage/keys";
import { GALLERY_TABLES, DEFAULT_MAX_UPLOAD_BYTES } from "../constants";
import type { Gallery, GalleryJob, GalleryPhoto, Derivative } from "../types";
import { PermanentGalleryError, processImage, type ImageResult } from "./image";
import { archiveNames, splitArchiveParts, writeArchive } from "./archive";
export interface JobContext {
  db: SupabaseClient;
  storage: GalleryStorage;
  job: GalleryJob;
  checkLease: () => void;
  createdKeys: string[];
  maxZipBytes: number;
  progress: (value: number) => Promise<void>;
}
async function photoForJob(c: JobContext) {
  const { data, error } = await c.db
    .from(GALLERY_TABLES.photos)
    .select("*")
    .eq("id", c.job.photo_id)
    .eq("gallery_id", c.job.gallery_id)
    .single();
  if (error) throw error;
  const photo = data as GalleryPhoto;
  if (photo.status !== "processing")
    throw new PermanentGalleryError("Photo is no longer processing");
  return photo;
}
export async function processPhotoJob(c: JobContext) {
  const photo = await photoForJob(c);
  const maxBytes = Number(
    process.env.GALLERY_MAX_UPLOAD_BYTES ?? DEFAULT_MAX_UPLOAD_BYTES,
  );
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1)
    throw new Error("Invalid gallery upload limit configuration");
  if (photo.size_bytes > maxBytes)
    throw new PermanentGalleryError("Original exceeds processing limit");
  const temp = await mkdtemp(join(tmpdir(), "gallery-worker-"));
  try {
    const input = join(temp, "original");
    await downloadOriginal(c, photo, input);
    c.checkLease();
    await c.progress(10);
    const processed = await processImage(input, temp, {
      mimeType: photo.mime_type,
      bytes: photo.size_bytes,
      checksum: photo.checksum,
    });
    const derivatives = await uploadDerivatives(c, photo, processed);
    return {
      photo: {
        width: processed.width,
        height: processed.height,
        checksum: processed.checksum,
        mime_type: processed.mime_type,
        capture_date: processed.capture_date,
        derivatives,
      },
    };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
async function uploadDerivatives(
  c: JobContext,
  photo: GalleryPhoto,
  processed: ImageResult,
) {
  const derivatives: GalleryPhoto["derivatives"] = {};
  for (const [kind, item] of Object.entries(processed.derivatives) as [
    Derivative,
    (typeof processed.derivatives)[Derivative],
  ][]) {
    c.checkLease();
    const key = derivativeKey(
      photo.gallery_id,
      photo.id,
      photo.version,
      kind,
      c.job.lease_token!,
    );
    c.createdKeys.push(key);
    await c.storage.put(key, createReadStream(item.path), {
      contentType: kind === "web" ? "image/jpeg" : "image/webp",
      bytes: item.bytes,
    });
    derivatives[kind] = {
      key,
      bytes: item.bytes,
      width: item.width,
      height: item.height,
    };
    await c.progress(20 + Object.keys(derivatives).length * 18);
  }
  return derivatives;
}
async function downloadOriginal(
  c: JobContext,
  photo: GalleryPhoto,
  target: string,
) {
  let bytes = 0;
  const bounded = new Transform({
    transform(chunk, _, cb) {
      bytes += chunk.length;
      try {
        c.checkLease();
        if (bytes > photo.size_bytes)
          throw new PermanentGalleryError("Original exceeds declared size");
        cb(null, chunk);
      } catch (e) {
        cb(e as Error);
      }
    },
  });
  await pipeline(
    await c.storage.get(photo.original_key),
    bounded,
    createWriteStream(target, { flags: "wx" }),
  );
}
function verifyZipGallery(gallery: Gallery, c: JobContext) {
  const admin = c.job.payload.admin === true;
  if (
    gallery.status === "deleted" ||
    gallery.revision !== c.job.payload.revision ||
    (!admin &&
      (gallery.status !== "published" ||
        !gallery.downloads_enabled ||
        !gallery.gallery_downloads ||
        (gallery.expires_at && Date.parse(gallery.expires_at) <= Date.now())))
  )
    throw new PermanentGalleryError(
      "Gallery is no longer eligible for this download",
    );
  const resolution = c.job.payload.resolution;
  if (resolution !== "original" && resolution !== "web")
    throw new PermanentGalleryError("Invalid ZIP resolution");
  if (
    !admin &&
    (resolution === "original"
      ? !gallery.original_downloads
      : !gallery.web_downloads)
  )
    throw new PermanentGalleryError("Resolution disabled");
  return resolution;
}
async function zipSelection(c: JobContext) {
  const { data: g, error: ge } = await c.db
    .from(GALLERY_TABLES.galleries)
    .select("*")
    .eq("id", c.job.gallery_id)
    .single();
  if (ge) throw ge;
  const gallery = g as Gallery;
  const resolution = verifyZipGallery(gallery, c);
  const ids = c.job.payload.photo_ids;
  if (!ids?.length || ids.length > 10000 || new Set(ids).size !== ids.length)
    throw new PermanentGalleryError("Invalid ZIP selection");
  const photos: GalleryPhoto[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await c.db
      .from(GALLERY_TABLES.photos)
      .select("*")
      .eq("gallery_id", gallery.id)
      .eq("hidden", false)
      .eq("status", "ready")
      .in("id", ids.slice(i, i + 200));
    if (error) throw error;
    photos.push(...(data as GalleryPhoto[]));
  }
  if (photos.length !== ids.length)
    throw new PermanentGalleryError("Download selection changed");
  const ordered = ids.map((id) => photos.find((p) => p.id === id)!);
  const names = archiveNames(
    ordered.map((p) =>
      resolution === "web"
        ? p.original_filename.replace(/\.[^.]*$/, "") + ".jpg"
        : p.original_filename,
    ),
  );
  return ordered.map((p, i) => {
    const file =
      resolution === "original"
        ? { key: p.original_key, bytes: p.size_bytes }
        : p.derivatives.web;
    if (!file) throw new PermanentGalleryError("Web image unavailable");
    return { ...file, filename: names[i] };
  });
}
export async function processZipJob(c: JobContext) {
  const entries = await zipSelection(c);
  const overhead = entries.length * 1024 + 65536;
  const budget = c.maxZipBytes - overhead;
  if (budget < 1) throw new PermanentGalleryError("ZIP part limit too small");
  const groups = splitArchiveParts(entries, budget);
  const parts = [];
  for (const [i, group] of groups.entries()) {
    c.checkLease();
    await zipSelection(c);
    const key = zipKey(c.job.gallery_id, c.job.id, c.job.lease_token!, i + 1);
    c.createdKeys.push(key);
    const bytes = await writeArchive(
      c.storage,
      group,
      key,
      c.maxZipBytes,
      c.checkLease,
    );
    parts.push({
      key,
      filename: `gallery-${c.job.payload.resolution}-${i + 1}.zip`,
      bytes,
    });
    await c.progress(Math.floor(((i + 1) / groups.length) * 95));
  }
  await zipSelection(c);
  return {
    parts,
    revision: c.job.payload.revision,
    photo_ids: c.job.payload.photo_ids,
  };
}
export async function processPurgeJob(c: JobContext) {
  const { data, error } = await c.db
    .from(GALLERY_TABLES.galleries)
    .select("status")
    .eq("id", c.job.gallery_id)
    .single();
  if (error) throw error;
  if (data.status !== "deleted")
    throw new PermanentGalleryError("Only deleted galleries can be purged");
  for await (const object of c.storage.list(`galleries/${c.job.gallery_id}/`)) {
    c.checkLease();
    await c.storage.delete(object.key);
  }
  return { purged: true };
}
