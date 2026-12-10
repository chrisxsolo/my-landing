import { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { GALLERY_TABLES as T, MEDIA_TTL_SECONDS } from "./constants";
import { clearAttempts, rateLimit, type GalleryAccess } from "./access";
import { checked } from "./http";
import { GalleryError, uuid, verifySecret } from "./security";
import { getGalleryStorage } from "./storage";
import { activity, allPhotos } from "./store";
import { authorizePhoto } from "./media";
import type { Gallery, GalleryJob, GalleryPhoto, Resolution } from "./types";

export const downloadInput = z
  .object({
    resolution: z.enum(["original", "web"]),
    pin: z.string().max(128).optional(),
    email: z.email().optional(),
    photo_ids: z.array(uuid).min(1).max(10000).optional(),
    set_id: uuid.optional(),
  })
  .strict();
type DownloadInput = z.infer<typeof downloadInput>;
export async function checkDownload(
  db: SupabaseClient,
  req: NextRequest,
  access: GalleryAccess,
  input: DownloadInput,
  bulk: boolean,
) {
  if (access.admin) return;
  const g = access.gallery;
  if (
    !g.downloads_enabled ||
    (bulk ? !g.gallery_downloads : !g.individual_downloads)
  )
    throw new GalleryError("Downloads are disabled for this gallery.", 403);
  if (
    input.resolution === "original" ? !g.original_downloads : !g.web_downloads
  )
    throw new GalleryError("This download resolution is disabled.", 403);
  if (g.download_pin_hash) {
    const attemptKey = await rateLimit(db, req, g, "download_pin");
    if (!(await verifySecret(input.pin ?? "", g.download_pin_hash)))
      throw new GalleryError("The download PIN is not valid.", 403);
    await clearAttempts(db, attemptKey);
  }
  if (g.require_download_email && !input.email && !access.email)
    throw new GalleryError("Enter your email address to download.", 400);
}
function downloadObject(photo: GalleryPhoto, resolution: Resolution) {
  if (resolution === "original")
    return { key: photo.original_key, filename: photo.original_filename };
  if (!photo.derivatives.web)
    throw new GalleryError("Web download is not ready.", 409);
  return {
    key: photo.derivatives.web.key,
    filename: photo.original_filename.replace(/\.[^.]+$/, "") + ".jpg",
  };
}
export async function singleDownload(
  db: SupabaseClient,
  req: NextRequest,
  access: GalleryAccess,
  photoId: string,
  input: DownloadInput,
) {
  await checkDownload(db, req, access, input, false);
  const photo = await authorizePhoto(db, access.gallery, photoId);
  const object = downloadObject(photo, input.resolution);
  await activity(db, access.gallery.id, "individual_download_requested", {
    photo_id: photo.id,
    resolution: input.resolution,
    admin: access.admin,
  });
  return {
    url: await getGalleryStorage().signGet(object.key, {
      filename: object.filename,
      expiresIn: MEDIA_TTL_SECONDS,
    }),
    expires_in: MEDIA_TTL_SECONDS,
  };
}
async function selectedPhotos(
  db: SupabaseClient,
  gallery: Gallery,
  input: DownloadInput,
) {
  const photos = (await allPhotos(db, gallery.id)).filter(
    (p) => p.status === "ready" && !p.hidden,
  );
  let ids = input.photo_ids;
  if (input.set_id) {
    const members: string[] = [];
    for (let offset = 0; ; offset += 500) {
      const batch =
        checked(
          await db
            .from(T.photoSets)
            .select("photo_id")
            .eq("gallery_id", gallery.id)
            .eq("set_id", input.set_id)
            .order("photo_id")
            .range(offset, offset + 499),
        ) ?? [];
      members.push(...batch.map((p) => p.photo_id));
      if (batch.length < 500) break;
    }
    ids = input.photo_ids
      ? input.photo_ids.filter((id) => members.includes(id))
      : members;
  }
  const selected = ids ? photos.filter((p) => ids.includes(p.id)) : photos;
  if (input.photo_ids && selected.length !== new Set(input.photo_ids).size)
    throw new GalleryError(
      "A selected photo is unavailable or belongs to another gallery.",
      404,
    );
  if (!selected.length)
    throw new GalleryError("There are no ready photographs to download.", 409);
  return selected.map((p) => p.id).sort();
}
export async function requestArchive(
  db: SupabaseClient,
  req: NextRequest,
  access: GalleryAccess,
  input: DownloadInput,
) {
  await checkDownload(db, req, access, input, true);
  await rateLimit(db, req, access.gallery, "archive", 30);
  const photo_ids = await selectedPhotos(db, access.gallery, input);
  const payload = {
    resolution: input.resolution,
    photo_ids,
    revision: access.gallery.revision,
    access_version: access.gallery.access_version,
    admin: access.admin,
  };
  const existing = checked(
    await db
      .from(T.jobs)
      .select("*")
      .eq("gallery_id", access.gallery.id)
      .eq("kind", "zip")
      .in("status", ["queued", "running", "ready"])
      .contains("payload", payload)
      .order("created_at", { ascending: false })
      .limit(10),
  ) as GalleryJob[];
  const reusable = existing.find(
    (j) =>
      JSON.stringify(j.payload.photo_ids) === JSON.stringify(photo_ids) &&
      (j.status !== "ready" || Date.parse(j.expires_at ?? "") > Date.now()),
  );
  if (reusable) return { job_id: reusable.id, status: reusable.status };
  const job = checked(
    await db
      .from(T.jobs)
      .insert({ gallery_id: access.gallery.id, kind: "zip", payload })
      .select("id,status")
      .single(),
  );
  await activity(db, access.gallery.id, "gallery_download_requested", {
    job_id: job!.id,
    resolution: input.resolution,
    photos: photo_ids.length,
    admin: access.admin,
  });
  return { job_id: job!.id, status: job!.status };
}
export async function archiveStatus(
  db: SupabaseClient,
  access: GalleryAccess,
  id: string,
) {
  uuid.parse(id);
  const job = checked(
    await db
      .from(T.jobs)
      .select("*")
      .eq("id", id)
      .eq("gallery_id", access.gallery.id)
      .eq("kind", "zip")
      .maybeSingle(),
  ) as GalleryJob | null;
  if (!job || (!access.admin && job.payload.admin))
    throw new GalleryError("Download not found.", 404);
  if (
    job.payload.revision !== access.gallery.revision ||
    (!access.admin &&
      job.payload.access_version !== access.gallery.access_version)
  )
    throw new GalleryError("Gallery changed. Prepare a new download.", 409);
  if (
    !access.admin &&
    (!access.gallery.downloads_enabled || !access.gallery.gallery_downloads)
  )
    throw new GalleryError("Downloads are disabled.", 403);
  if (job.status !== "ready")
    return {
      id,
      status: job.status,
      progress: job.progress,
      error: job.error,
      parts: [],
    };
  if (!job.expires_at || Date.parse(job.expires_at) <= Date.now())
    throw new GalleryError("Download expired. Prepare a new download.", 410);
  const parts = await Promise.all(
    (job.result.parts ?? []).map(async (part) => ({
      filename: part.filename,
      bytes: part.bytes,
      url: await getGalleryStorage().signGet(part.key, {
        filename: part.filename,
        expiresIn: MEDIA_TTL_SECONDS,
      }),
    })),
  );
  return {
    id,
    status: job.status,
    progress: 100,
    parts,
    expires_at: job.expires_at,
  };
}
