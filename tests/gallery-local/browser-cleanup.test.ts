import { afterAll, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { db, anon, request } from "./support";
import { getGalleryStorage, derivativeKey } from "../../lib/galleries/storage";
import { cleanupBrowserFiles, BROWSER_CLEANUP_TABLE } from "../../lib/galleries/browserCleanup";
import { referencedKeys } from "../../lib/galleries/maintenance";
import { DERIVATIVE_KINDS } from "../../lib/galleries/browserDerivativeSchema";
const galleries: string[] = [];
const past = () => new Date(Date.now() - 1000).toISOString();
async function fixture() {
  const gallery = randomUUID();
  galleries.push(gallery);
  const created = await db.from("client_galleries").insert({ id: gallery, slug: "cleanup-" + gallery,
    title: "Cleanup fixture", client_name: "Local", client_email: "local@example.invalid", privacy: "unlisted" });
  expect(created.error).toBeNull();
  const photo = randomUUID();
  const attempt = randomUUID();
  const original = `galleries/${gallery}/photos/${photo}/original.jpg`;
  const derivatives = Object.fromEntries(DERIVATIVE_KINDS.map(kind => [kind, {
    key: derivativeKey(gallery, photo, 1, kind, attempt), width: 10, height: 10, bytes: 1, checksum: "0".repeat(64),
  }]));
  const expires_at = new Date(Date.now() + 900_000).toISOString();
  const manifest = { id: attempt, version: 1, expires_at, width: 10, height: 10, capture_date: null, derivatives };
  const inserted = await db.from("gallery_photos").insert({ id: photo, gallery_id: gallery, original_filename: "original.jpg",
    original_key: original, mime_type: "image/jpeg", size_bytes: 1, checksum: "0".repeat(64),
    status: "processing", uploaded_at: new Date().toISOString(), browser_attempt: manifest });
  expect(inserted.error).toBeNull();
  return { gallery, photo, attempt, original, manifest, keys: Object.values(derivatives).map(d => d.key) };
}
async function put(key: string) {
  await getGalleryStorage().put(key, Readable.from("x"), { contentType: "image/webp" });
}
async function due(gallery: string) {
  const result = await db.from(BROWSER_CLEANUP_TABLE).update({ not_before: past(), next_check_at: past() }).eq("gallery_id", gallery);
  expect(result.error).toBeNull();
}
afterAll(async () => {
  for (const gallery of galleries) {
    for await (const object of getGalleryStorage().list(`galleries/${gallery}/`)) await getGalleryStorage().delete(object.key);
    await db.from("client_galleries").delete().eq("id", gallery);
    await db.from(BROWSER_CLEANUP_TABLE).delete().eq("gallery_id", gallery);
  }
});
it("references active derivatives and retains canceled keys through the upload grace period", async () => {
  const f = await fixture();
  for (const key of [f.original, ...f.keys]) await put(key);
  const referenced = await referencedKeys(db);
  expect(f.keys.every(key => referenced.has(key))).toBe(true);
  const canceled = await db.rpc("gallery_cancel_browser_processing", { p_gallery: f.gallery, p_photo: f.photo, p_attempt: f.attempt });
  expect(canceled.data).toBe(true);
  const row = await db.from(BROWSER_CLEANUP_TABLE).select("*").eq("attempt_id", f.attempt).single();
  expect(row.data.keys.sort()).toEqual([...f.keys].sort());
  expect(Date.parse(row.data.not_before)).toBeGreaterThan(Date.parse(f.manifest.expires_at));
  await cleanupBrowserFiles(db);
  expect(await getGalleryStorage().head(f.keys[0])).not.toBeNull();
  await due(f.gallery);
  await cleanupBrowserFiles(db);
  for (const key of f.keys) expect(await getGalleryStorage().head(key)).toBeNull();
  expect(await getGalleryStorage().head(f.original)).not.toBeNull();
  // The record remains so a previously authorized upload finishing late is caught too.
  expect((await db.from(BROWSER_CLEANUP_TABLE).select("id").eq("attempt_id", f.attempt)).data).toHaveLength(1);
  await put(f.keys[0]);
  await due(f.gallery);
  await cleanupBrowserFiles(db);
  expect(await getGalleryStorage().head(f.keys[0])).toBeNull();
});
it("retires abandoned expired attempts without deleting their original or any ready derivative", async () => {
  const f = await fixture();
  await put(f.original);
  await put(f.keys[0]);
  await put(f.keys[1]);
  await db.from("gallery_photos").update({ browser_attempt: { ...f.manifest, expires_at: past() } }).eq("id", f.photo);
  const retired = await db.rpc("gallery_retire_expired_browser_attempts");
  expect(retired.error).toBeNull();
  const photo = await db.from("gallery_photos").select("status,browser_attempt").eq("id", f.photo).single();
  expect(photo.data).toEqual({ status: "failed", browser_attempt: null });
  // A ready reference wins over a cleanup record, even if metadata was repaired later.
  await db.from("gallery_photos").update({ status: "ready", derivatives: { preview: { key: f.keys[0], bytes: 1, width: 10, height: 10 } } }).eq("id", f.photo);
  // Even a malformed cleanup record cannot turn an original into a retired derivative.
  await db.from(BROWSER_CLEANUP_TABLE).update({ keys: [f.keys[0], f.keys[1], f.original, f.keys[3]] }).eq("attempt_id", f.attempt);
  await due(f.gallery);
  await cleanupBrowserFiles(db);
  expect(await getGalleryStorage().head(f.original)).not.toBeNull();
  expect(await getGalleryStorage().head(f.keys[0])).not.toBeNull();
  expect(await getGalleryStorage().head(f.keys[1])).toBeNull();
});
it("retains confirmed purge tombstones across empty sweeps to catch late uploads in bounded batches", async () => {
  const f = await fixture();
  await db.from("client_galleries").update({ status: "deleted", deleted_at: new Date(Date.now() - 31 * 86400_000).toISOString(),
    purging_at: new Date(Date.now() - 901_000).toISOString() }).eq("id", f.gallery);
  const finished = await db.rpc("gallery_finish_browser_purge", { p_gallery: f.gallery });
  expect(finished.data).toBe(true);
  const tombstone = await db.from(BROWSER_CLEANUP_TABLE).select("*").eq("gallery_id", f.gallery).single();
  expect(tombstone.data.kind).toBe("purged_prefix");
  await due(f.gallery);
  await cleanupBrowserFiles(db);
  expect((await db.from(BROWSER_CLEANUP_TABLE).select("id").eq("gallery_id", f.gallery)).data).toHaveLength(1);
  for (let i = 0; i < 30; i++) await put(`galleries/${f.gallery}/late-${i}`);
  await due(f.gallery);
  const first = await cleanupBrowserFiles(db);
  expect(first.deleted_count).toBeLessThanOrEqual(25);
  expect(first.remaining).toBeGreaterThan(0);
  await cleanupBrowserFiles(db);
  const leftover = [];
  for await (const object of getGalleryStorage().list(`galleries/${f.gallery}/`)) leftover.push(object.key);
  expect(leftover).toEqual([]);
  expect((await db.from(BROWSER_CLEANUP_TABLE).select("id").eq("gallery_id", f.gallery)).data).toHaveLength(1);
});
it("denies anonymous cleanup route, tables, and expiry retirement", async () => {
  const denied = await request("/api/admin/galleries/maintenance", "POST", { action: "cleanup_browser_files" }, "");
  expect(denied.response.status).toBe(401);
  expect((await anon.from(BROWSER_CLEANUP_TABLE).select("*")).error).not.toBeNull();
  expect((await anon.rpc("gallery_retire_expired_browser_attempts")).error).not.toBeNull();
});
