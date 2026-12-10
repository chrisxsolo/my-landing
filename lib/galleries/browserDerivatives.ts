import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { GALLERY_CACHE_CONTROL, UPLOAD_TTL_SECONDS } from "./constants";
import { checked } from "./http";
import { GalleryError } from "./security";
import { getGalleryStorage, derivativeKey } from "./storage";
import { assertEditable, requirePhoto } from "./store";
import { galleryProcessingMode } from "./mode";
import type { Gallery, GalleryPhoto } from "./types";
import { DERIVATIVE_KINDS, derivativeActionInput, validateDerivativeDimensions, type BeginDerivatives, type BrowserAttempt } from "./browserDerivativeSchema";
import { verifyBrowserDerivative } from "./verifyBrowserDerivative";
export { derivativeActionInput } from "./browserDerivativeSchema";

async function begin(db: SupabaseClient, gallery: Gallery, photo: GalleryPhoto, input: BeginDerivatives) {
  validateDerivativeDimensions(input);
  const attemptId = randomUUID();
  const derivatives = Object.fromEntries(DERIVATIVE_KINDS.map(kind => [kind, {
    ...input.derivatives[kind], key: derivativeKey(gallery.id, photo.id, photo.version, kind, attemptId),
  }]));
  const attempt = checked(await db.rpc("gallery_begin_browser_processing", {
    p_gallery: gallery.id, p_photo: photo.id, p_version: photo.version,
    p_attempt: { id: attemptId, width: input.width, height: input.height,
      capture_date: input.capture_date, derivatives },
  })) as BrowserAttempt | null;
  if (!attempt) throw new GalleryError("Processing is already active or the photograph changed. Resume after the current attempt expires.", 409);
  const storage = getGalleryStorage();
  const expiresIn = Math.max(1, Math.min(UPLOAD_TTL_SECONDS, Math.floor((Date.parse(attempt.expires_at) - Date.now()) / 1000)));
  const uploads = Object.fromEntries(await Promise.all(DERIVATIVE_KINDS.map(async kind => {
    const d = attempt.derivatives[kind];
    const contentType = kind === "web" ? "image/jpeg" : "image/webp";
    // The S3 presigner binds SHA-256 in the query. Repeating it as a header breaks R2 signing.
    const headers = { "Content-Type": contentType, "If-None-Match": "*", "Cache-Control": GALLERY_CACHE_CONTROL };
    return [kind, { upload_url: await storage.signUpload(d.key, { contentType, bytes: d.bytes, checksum: d.checksum, expiresIn }), headers }];
  })));
  return { attempt_id: attempt.id, expires_at: attempt.expires_at, uploads };
}
async function finish(db: SupabaseClient, gallery: Gallery, photo: GalleryPhoto, attemptId: string) {
  const attempt = photo.browser_attempt;
  if (!attempt || attempt.id !== attemptId || attempt.version !== photo.version)
    throw new GalleryError("This processing attempt was replaced. Select the file again.", 409);
  if (photo.status === "ready") return { photo_id: photo.id, status: "ready" };
  if (photo.status !== "processing" || Date.parse(attempt.expires_at) <= Date.now())
    throw new GalleryError("Processing attempt expired. Select the file again.", 409);
  // Validate sequentially to cap request memory at one small derivative.
  for (const kind of DERIVATIVE_KINDS)
    await verifyBrowserDerivative(getGalleryStorage(), kind, attempt.derivatives[kind]);
  const ok = checked(await db.rpc("gallery_finish_browser_processing", {
    p_gallery: gallery.id, p_photo: photo.id, p_attempt: attempt.id, p_version: attempt.version,
  }));
  if (!ok) throw new GalleryError("This processing attempt expired or the gallery changed. Select the file again.", 409);
  return { photo_id: photo.id, status: "ready" };
}
export async function browserDerivativeAction(db: SupabaseClient, gallery: Gallery, photoId: string, input: z.infer<typeof derivativeActionInput>) {
  assertEditable(gallery);
  if (galleryProcessingMode() !== "browser") throw new GalleryError("Browser processing is disabled.", 409);
  const photo = await requirePhoto(db, gallery.id, photoId);
  if (input.action === "begin") return begin(db, gallery, photo, input);
  if (input.action === "complete") return finish(db, gallery, photo, input.attempt_id);
  const ok = checked(await db.rpc("gallery_cancel_browser_processing", {
    p_gallery: gallery.id, p_photo: photo.id, p_attempt: input.attempt_id,
  }));
  if (!ok) throw new GalleryError("This processing attempt is no longer active.", 409);
  return { photo_id: photo.id, status: "failed" };
}
