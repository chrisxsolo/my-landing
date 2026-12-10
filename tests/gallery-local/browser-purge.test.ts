import { afterAll, expect, it } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { db } from "./support";
import { getGalleryStorage } from "../../lib/galleries/storage";
import { BROWSER_CLEANUP_TABLE } from "../../lib/galleries/browserCleanup";
import { continueBrowserPurge } from "../../lib/galleries/browserPurge";
import { requireGallery } from "../../lib/galleries/store";
import { browserDerivativeAction } from "../../lib/galleries/browserDerivatives";
const id = randomUUID();
afterAll(async () => {
  for await (const object of getGalleryStorage().list(`galleries/${id}/`)) await getGalleryStorage().delete(object.key);
  await db.from("client_galleries").delete().eq("id", id);
  await db.from(BROWSER_CLEANUP_TABLE).delete().eq("gallery_id", id);
});
it("bounds deletion, waits out upload URLs, rejects restoration, and completes only on admin continuation", async () => {
  const created = await db.from("client_galleries").insert({ id, slug: "purge-browser-" + id,
    title: "Purge browser fixture", client_name: "Local", client_email: "local@example.invalid", privacy: "unlisted",
    status: "deleted", deleted_at: new Date(Date.now() - 31 * 86400_000).toISOString() });
  expect(created.error).toBeNull();
  const photoId = randomUUID();
  const originalKey = `galleries/${id}/photos/${photoId}/original.jpg`;
  const uploadId = await getGalleryStorage().startMultipart(originalKey, "image/jpeg");
  const photo = await db.from("gallery_photos").insert({ id: photoId, gallery_id: id, original_filename: "pending.jpg",
    original_key: originalKey, mime_type: "image/jpeg", size_bytes: 100,
    checksum: createHash("sha256").update("original").digest("hex"), upload_id: uploadId });
  expect(photo.error).toBeNull();
  for (let i = 0; i < 30; i++) await getGalleryStorage().put(`galleries/${id}/fixture-${i}`, Readable.from("x"), { contentType: "image/jpeg" });
  const scheduled = await db.rpc("gallery_begin_browser_purge", { p_gallery: id, p_days: 30 });
  expect(scheduled.error).toBeNull();
  const g = await requireGallery(db, id);
  expect(g.purging_at).toBeTruthy();
  const restore = await db.from("client_galleries").update({ status: "draft" }).eq("id", id);
  expect(restore.error).not.toBeNull();
  const jobs = await db.from("gallery_jobs").select("status,payload").eq("gallery_id", id);
  expect(jobs.data).toEqual([{ status: "running", payload: { mode: "browser" } }]);
  const first = await continueBrowserPurge(db, g);
  expect(first).toEqual({ status: "purging", deleted_count: 25 });
  expect(await continueBrowserPurge(db, g)).toEqual({ status: "purging", deleted_count: 5 });
  expect(await continueBrowserPurge(db, g)).toMatchObject({ status: "waiting", deleted_count: 0 });
  const finishEarly = await db.rpc("gallery_finish_browser_purge", { p_gallery: id });
  expect(finishEarly.data).toBe(false);
  await expect(browserDerivativeAction(db, g, photoId, { action: "cancel", attempt_id: randomUUID() })).rejects.toThrow(/Restore/);
  await db.from("client_galleries").update({ purging_at: new Date(Date.now() - 901_000).toISOString() }).eq("id", id);
  expect(await continueBrowserPurge(db, await requireGallery(db, id))).toEqual({ status: "complete", deleted_count: 0 });
  expect((await db.from("client_galleries").select("id").eq("id", id)).data).toEqual([]);
});
