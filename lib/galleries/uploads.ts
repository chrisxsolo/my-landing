import { derivativeSizes } from "./workers/imageSettings";
import { galleryProcessingMode } from "./mode";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  GALLERY_TABLES as T,
  MULTIPART_PART_BYTES,
  UPLOAD_TTL_SECONDS,
  GALLERY_CACHE_CONTROL,
} from "./constants";
import { checked } from "./http";
import { GalleryError, validateUpload } from "./security";
import { getGalleryStorage, originalKey } from "./storage";
import { assertEditable, requirePhoto } from "./store";
import type { Gallery, GalleryPhoto } from "./types";

export async function uploadInstructions(photo: GalleryPhoto) {
  const storage = getGalleryStorage();
  const processing_mode = galleryProcessingMode();
  const details = { ...(processing_mode === "browser" ? { derivative_sizes: Object.fromEntries(derivativeSizes()) } : {}), processing_mode, requires_browser: processing_mode === "browser" && photo.status !== "ready", original_uploaded: Boolean(photo.uploaded_at) };
  if (photo.status === "ready" || photo.status === "processing" || photo.uploaded_at)
    return { photo_id: photo.id, status: photo.status, ...details, attempt_expires_at: photo.browser_attempt?.expires_at };
  if (photo.upload_id)
    return {
      photo_id: photo.id,
      status: photo.status,
      ...details,
      mode: "multipart",
      part_size: MULTIPART_PART_BYTES,
      parts: await storage.listParts(photo.original_key, photo.upload_id),
      expires_in: UPLOAD_TTL_SECONDS,
    };
  return {
    photo_id: photo.id,
    status: photo.status,
    ...details,
    mode: "single",
    upload_url: await storage.signUpload(photo.original_key, {
      contentType: photo.mime_type,
      bytes: photo.size_bytes,
      checksum: photo.checksum,
    }),
    headers: { "Content-Type": photo.mime_type, "If-None-Match": "*", "Cache-Control": GALLERY_CACHE_CONTROL },
    expires_in: UPLOAD_TTL_SECONDS,
  };
}
export async function startUpload(
  db: SupabaseClient,
  gallery: Gallery,
  raw: unknown,
) {
  assertEditable(gallery);
  const input = validateUpload(raw);
  const existing = checked(
    await db
      .from(T.photos)
      .select("*")
      .eq("gallery_id", gallery.id)
      .eq("checksum", input.checksum)
      .eq("size_bytes", input.size_bytes)
      .order("created_at")
      .limit(1),
  ) as GalleryPhoto[];
  if (existing[0] && !input.allow_duplicate) {
    if (existing[0].status === "ready")
      throw new GalleryError(
        "This photograph is already in the gallery. Choose upload another copy to keep both.",
        409,
      );
    return resumeUpload(db, gallery, existing[0]);
  }
  return createUpload(db, gallery, input);
}

export async function completeUpload(
  db: SupabaseClient,
  gallery: Gallery,
  photo: GalleryPhoto,
) {
  assertEditable(gallery);
  if (photo.status === "ready" || (photo.status === "processing" && photo.uploaded_at))
    return uploadInstructions(photo);
  const storage = getGalleryStorage();
  let info = await storage.head(photo.original_key);
  if (!info && photo.upload_id) {
    const parts = await storage.listParts(photo.original_key, photo.upload_id);
    const count = Math.ceil(photo.size_bytes / MULTIPART_PART_BYTES);
    if (
      parts.length !== count ||
      parts.some(
        (p, i) =>
          p.partNumber !== i + 1 ||
          p.bytes !==
            Math.min(
              MULTIPART_PART_BYTES,
              photo.size_bytes - i * MULTIPART_PART_BYTES,
            ),
      )
    ) {
      throw new GalleryError(
        "Some upload parts are missing or have the wrong size. Resume the upload.",
        409,
      );
    }
    await storage.completeMultipart(photo.original_key, photo.upload_id, parts);
    info = await storage.head(photo.original_key);
  }
  if (
    !info ||
    info.bytes !== photo.size_bytes ||
    info.contentType !== photo.mime_type
  )
    throw new GalleryError(
      "Uploaded file size or type does not match. Retry the upload.",
      409,
    );
  const accepted = checked(
    await db.rpc(galleryProcessingMode() === "browser" ? "gallery_accept_browser_upload" : "gallery_queue_processing", {
      p_gallery: gallery.id,
      p_photo: photo.id,
    }),
  );
  if (accepted === false) throw new GalleryError("The gallery or photograph changed. Resume the upload.", 409);
  return { photo_id: photo.id, status: "processing", derivative_sizes: galleryProcessingMode() === "browser" ? Object.fromEntries(derivativeSizes()) : undefined, processing_mode: galleryProcessingMode(), requires_browser: galleryProcessingMode() === "browser", original_uploaded: true };
}
export async function uploadAction(
  db: SupabaseClient,
  gallery: Gallery,
  photoId: string,
  input: { action: string; part_number?: number },
) {
  assertEditable(gallery);
  const photo = await requirePhoto(db, gallery.id, photoId);
  if (input.action === "complete") return completeUpload(db, gallery, photo);
  if (input.action === "resume") {
    if (photo.status === "failed" && !photo.uploaded_at) return { photo_id: photo.id, status: "failed", error: photo.error };
    return resumeUpload(db, gallery, photo);
  }
  if (["ready", "processing"].includes(photo.status))
    throw new GalleryError("Upload has already completed.", 409);
  if (input.action === "sign_part")
    return signUploadPart(photo, input.part_number);
  if (input.action === "cancel") {
    if (photo.upload_id)
      await getGalleryStorage().abortMultipart(
        photo.original_key,
        photo.upload_id,
      );
    checked(
      await db
        .from(T.photos)
        .update({
          status: "failed",
          upload_id: null,
          error: "Upload canceled. Select the file again to retry.",
        })
        .eq("id", photo.id),
    );
    return { status: "failed" };
  }
  throw new GalleryError("Unknown upload action.");
}

async function createUpload(
  db: SupabaseClient,
  gallery: Gallery,
  input: ReturnType<typeof validateUpload>,
) {
  const id = randomUUID();
  const key = originalKey(gallery.id, id, input.mime_type);
  const row = checked(
    await db
      .from(T.photos)
      .insert({
        id,
        gallery_id: gallery.id,
        original_filename: input.filename,
        original_key: key,
        mime_type: input.mime_type,
        size_bytes: input.size_bytes,
        checksum: input.checksum,
        status: "uploading",
        sort_order: Math.floor(Date.now() / 1000),
      })
      .select("*")
      .single(),
  ) as GalleryPhoto;
  if (input.size_bytes > 2 * MULTIPART_PART_BYTES) {
    const uploadId = await getGalleryStorage().startMultipart(
      key,
      input.mime_type,
    );
    const updated = checked(
      await db
        .from(T.photos)
        .update({ upload_id: uploadId })
        .eq("id", id)
        .select("*")
        .single(),
    ) as GalleryPhoto;
    return uploadInstructions(updated);
  }
  return uploadInstructions(row);
}
async function signUploadPart(photo: GalleryPhoto, partNumber?: number) {
  if (
    !photo.upload_id ||
    !partNumber ||
    partNumber > Math.ceil(photo.size_bytes / MULTIPART_PART_BYTES)
  )
    throw new GalleryError("Invalid upload part.");
  const bytes = Math.min(
    MULTIPART_PART_BYTES,
    photo.size_bytes - (partNumber - 1) * MULTIPART_PART_BYTES,
  );
  return {
    upload_url: await getGalleryStorage().signPart(
      photo.original_key,
      photo.upload_id,
      partNumber,
      bytes,
    ),
  };
}

async function resumeUpload(db: SupabaseClient, gallery: Gallery, photo: GalleryPhoto) {
  if ((photo.status === "failed" || !["ready", "processing"].includes(photo.status)) && await getGalleryStorage().head(photo.original_key)) {
    const completed = await completeUpload(db, gallery, photo);
    return completed;
  }
  return uploadInstructions(photo);
}
