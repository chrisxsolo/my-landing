import { afterAll, beforeAll, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import sharp from "sharp";
import { NextRequest } from "next/server";
import { db, anon, newGallery, request } from "./support";
import { getGalleryStorage } from "../../lib/galleries/storage";
import { BROWSER_CLEANUP_TABLE } from "../../lib/galleries/browserCleanup";
import { startUpload, completeUpload } from "../../lib/galleries/uploads";
import { browserDerivativeAction } from "../../lib/galleries/browserDerivatives";
import { requestArchive, archiveStatus } from "../../lib/galleries/downloads";
import { browserArchivePhoto } from "../../lib/galleries/browserDownloads";
import { requireGallery, requirePhoto } from "../../lib/galleries/store";
import { DERIVATIVE_KINDS, type BeginDerivatives } from "../../lib/galleries/browserDerivativeSchema";
import { derivativeSizes } from "../../lib/galleries/workers/imageSettings";
import type { Gallery } from "../../lib/galleries/types";
let gallery: Gallery;
const previous = { processing: process.env.GALLERY_PROCESSING_MODE, download: process.env.GALLERY_DOWNLOAD_MODE };
beforeAll(async () => {
  process.env.GALLERY_PROCESSING_MODE = "browser";
  process.env.GALLERY_DOWNLOAD_MODE = "browser";
  gallery = await newGallery({ privacy: "unlisted" });
});
afterAll(async () => {
  for await (const object of getGalleryStorage().list(`galleries/${gallery.id}/`)) await getGalleryStorage().delete(object.key);
  await db.from("client_galleries").delete().eq("id", gallery.id);
  await db.from(BROWSER_CLEANUP_TABLE).delete().eq("gallery_id", gallery.id);
  for (const [name, value] of [["GALLERY_PROCESSING_MODE", previous.processing], ["GALLERY_DOWNLOAD_MODE", previous.download]])
    if (value === undefined) delete process.env[name!]; else process.env[name!] = value;
});
async function uploaded() {
  const bytes = await sharp({ create: { width: 480, height: 720, channels: 3, background: "red" } }).jpeg().toBuffer();
  const instructions = await startUpload(db, await requireGallery(db, gallery.id), {
    filename: "browser.jpg", mime_type: "image/jpeg", size_bytes: bytes.length,
    checksum: createHash("sha256").update(bytes).digest("hex"), allow_duplicate: true,
  });
  let photo = await requirePhoto(db, gallery.id, instructions.photo_id);
  await getGalleryStorage().put(photo.original_key, Readable.from(bytes), { contentType: "image/jpeg", bytes: bytes.length, checksum: photo.checksum });
  expect(await completeUpload(db, await requireGallery(db, gallery.id), photo)).toMatchObject({ processing_mode: "browser", requires_browser: true });
  photo = await requirePhoto(db, gallery.id, photo.id);
  const derivatives = {} as BeginDerivatives["derivatives"];
  const buffers: Record<string, Buffer> = {};
  for (const [kind, size] of derivativeSizes()) {
    let pipeline = sharp(bytes).resize({ width: size, height: size, fit: "inside", withoutEnlargement: true });
    pipeline = kind === "web" ? pipeline.jpeg() : pipeline.webp();
    const result = await pipeline.toBuffer({ resolveWithObject: true });
    buffers[kind] = result.data;
    derivatives[kind] = { width: result.info.width, height: result.info.height, bytes: result.data.length,
      checksum: createHash("sha256").update(result.data).digest("hex") };
  }
  return { photo, buffers, input: { action: "begin" as const, width: 480, height: 720, capture_date: null, derivatives } };
}
async function begin(photoId: string, input: BeginDerivatives) {
  return browserDerivativeAction(db, await requireGallery(db, gallery.id), photoId, input) as Promise<{ attempt_id: string; expires_at: string }>;
}
async function writeDerivatives(photoId: string, buffers: Record<string, Buffer>) {
  const photo = await requirePhoto(db, gallery.id, photoId);
  for (const kind of DERIVATIVE_KINDS) {
    const d = photo.browser_attempt!.derivatives[kind];
    await getGalleryStorage().put(d.key, Readable.from(buffers[kind]), { contentType: kind === "web" ? "image/jpeg" : "image/webp", bytes: d.bytes, checksum: d.checksum });
  }
}
it("creates no queued processing jobs and only one concurrent attempt can win", async () => {
  const { photo, input } = await uploaded();
  const { data: jobs } = await db.from("gallery_jobs").select("id").eq("photo_id", photo.id);
  expect(jobs).toEqual([]);
  const different = { ...input, derivatives: { ...input.derivatives, web: { ...input.derivatives.web, checksum: "1".repeat(64) } } };
  const attempts = await Promise.allSettled([begin(photo.id, input), begin(photo.id, different)]);
  expect(attempts.filter(r => r.status === "fulfilled")).toHaveLength(1);
  expect(attempts.filter(r => r.status === "rejected")).toHaveLength(1);
  const current = await requirePhoto(db, gallery.id, photo.id);
  expect(current.browser_attempt?.id).toBeTruthy();
});
it("resumes an identical attempt without extending its lease or changing keys", async () => {
  const { photo, input } = await uploaded();
  const first = await begin(photo.id, input);
  const second = await begin(photo.id, input);
  expect(second.attempt_id).toBe(first.attempt_id);
  expect(second.expires_at).toBe(first.expires_at);
});
it("rejects stale completion and cancellation after an expired attempt is replaced", async () => {
  const { photo, input, buffers } = await uploaded();
  const first = await begin(photo.id, input);
  const current = await requirePhoto(db, gallery.id, photo.id);
  await db.from("gallery_photos").update({ browser_attempt: { ...current.browser_attempt, expires_at: new Date(Date.now() - 1000).toISOString() } }).eq("id", photo.id);
  const second = await begin(photo.id, input);
  await writeDerivatives(photo.id, buffers);
  await expect(browserDerivativeAction(db, await requireGallery(db, gallery.id), photo.id, { action: "complete", attempt_id: first.attempt_id })).rejects.toThrow(/replaced/);
  await expect(browserDerivativeAction(db, await requireGallery(db, gallery.id), photo.id, { action: "cancel", attempt_id: first.attempt_id })).rejects.toThrow(/no longer active/);
  expect(await browserDerivativeAction(db, await requireGallery(db, gallery.id), photo.id, { action: "complete", attempt_id: second.attempt_id })).toMatchObject({ status: "ready" });
  expect((await requirePhoto(db, gallery.id, photo.id)).original_key).toBe(photo.original_key);
});
it("refuses missing derivatives and anonymous processing calls", async () => {
  const { photo, input } = await uploaded();
  const attempt = await begin(photo.id, input);
  await expect(browserDerivativeAction(db, await requireGallery(db, gallery.id), photo.id, { action: "complete", attempt_id: attempt.attempt_id })).rejects.toThrow(/missing/);
  const denied = await request(`/api/admin/galleries/${gallery.id}/uploads/${photo.id}/derivatives`, "POST", input, "");
  expect(denied.response.status).toBe(401);
  const rpc = await anon.rpc("gallery_finish_browser_processing", { p_gallery: gallery.id, p_photo: photo.id, p_attempt: attempt.attempt_id, p_version: photo.version });
  expect(rpc.error).not.toBeNull();
});
it("bulk browser grants work with individual downloads disabled and are revoked by gallery changes", async () => {
  await db.from("client_galleries").update({ status: "published", downloads_enabled: true, gallery_downloads: true, individual_downloads: false, original_downloads: true }).eq("id", gallery.id);
  const g = await requireGallery(db, gallery.id);
  const access = { gallery: g, admin: false, email: "", verified: false };
  const job = await requestArchive(db, new NextRequest("http://localhost:3100/api/galleries/test/downloads"), access,
    { resolution: "original" });
  expect(job).toMatchObject({ mode: "browser", status: "ready", part_limit_bytes: 67108864 });
  const manifest = await archiveStatus(db, access, job.job_id);
  expect(manifest).toHaveProperty("entries");
  const entries = (manifest as { entries: { photo_id: string }[] }).entries;
  expect(await browserArchivePhoto(db, access, job.job_id, entries[0].photo_id)).toHaveProperty("url");
  const { data: queued } = await db.from("gallery_jobs").select("id").eq("gallery_id", gallery.id).eq("status", "queued");
  expect(queued).toEqual([]);
  const bad = await request(`/api/galleries/${g.slug}/downloads/${job.job_id}/photo`, "POST", { photo_id: entries[0].photo_id }, "");
  expect(bad.response.status).toBe(403);
  await db.from("client_galleries").update({ download_pin_hash: "revoked" }).eq("id", gallery.id);
  const changed = await requireGallery(db, gallery.id);
  await expect(browserArchivePhoto(db, { ...access, gallery: changed }, job.job_id, entries[0].photo_id)).rejects.toThrow(/changed/);
});
