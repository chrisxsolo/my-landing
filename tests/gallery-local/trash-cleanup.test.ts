import { afterAll, expect, it } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { db } from "./support";
import { getGalleryStorage } from "../../lib/galleries/storage";
import { galleryAction, updateGallery } from "../../lib/galleries/manage";
import { requireGallery } from "../../lib/galleries/store";
import { continueBrowserPurge } from "../../lib/galleries/browserPurge";
const id = randomUUID();
const storage = getGalleryStorage();
const otherKey = `galleries/${randomUUID()}/unrelated.jpg`;
afterAll(async () => {
  await storage.delete(otherKey);
  for await (const object of storage.list(`galleries/${id}/`))
    await storage.delete(object.key);
  await db.from("client_galleries").delete().eq("id", id);
  await db.from("gallery_browser_cleanup").delete().eq("gallery_id", id);
});
it("persists a renamed title, then trash deletes only its files and cascades its photo records", async () => {
  await storage.put(otherKey, Readable.from("keep"), { contentType: "image/jpeg" });
  const title = "Original gallery title";
  expect(
    (
      await db
        .from("client_galleries")
        .insert({ id, slug: `trash-test-${id}`, title, status: "published" })
    ).error,
  ).toBeNull();
  await updateGallery(db, await requireGallery(db, id), {
    title: "Edited gallery title",
  });
  expect((await requireGallery(db, id)).title).toBe("Edited gallery title");
  const photoId = randomUUID();
  const originalKey = `galleries/${id}/photos/${photoId}/original.jpg`;
  const uploadId = await storage.startMultipart(originalKey, "image/jpeg");
  expect(
    (
      await db
        .from("gallery_photos")
        .insert({
          id: photoId,
          gallery_id: id,
          original_filename: "pending.jpg",
          original_key: originalKey,
          mime_type: "image/jpeg",
          size_bytes: 100,
          checksum: createHash("sha256").update("original").digest("hex"),
          upload_id: uploadId,
        })
    ).error,
  ).toBeNull();
  for (let i = 0; i < 30; i++)
    await storage.put(`galleries/${id}/fixture-${i}`, Readable.from("test"), {
      contentType: "image/jpeg",
    });
  const g = await requireGallery(db, id);
  await expect(galleryAction(db, g, "delete", "wrong title")).rejects.toThrow();
  const deleted = await galleryAction(db, g, "delete", g.title);
  expect(deleted.status).toBe("deleted");
  expect(deleted.purging_at).toBeTruthy();
  expect(
    (await db.from("client_galleries").update({ status: "draft" }).eq("id", id))
      .error,
  ).not.toBeNull();
  const purging = await requireGallery(db, id);
  await expect(galleryAction(db, purging, "restore")).rejects.toMatchObject({ status: 409 });
  expect(await continueBrowserPurge(db, purging)).toEqual({
    status: "purging",
    deleted_count: 25,
  });
  expect(await continueBrowserPurge(db, purging)).toEqual({
    status: "purging",
    deleted_count: 5,
  });
  expect(await continueBrowserPurge(db, purging)).toMatchObject({
    status: "waiting",
  });
  const objects = [];
  for await (const object of storage.list(`galleries/${id}/`))
    objects.push(object);
  expect(objects).toEqual([]);
  expect(await storage.head(otherKey)).toBeTruthy();
  await db
    .from("client_galleries")
    .update({ purging_at: new Date(Date.now() - 901000).toISOString() })
    .eq("id", id);
  expect(
    await continueBrowserPurge(db, await requireGallery(db, id)),
  ).toMatchObject({ status: "complete" });
  expect(
    (await db.from("client_galleries").select("id").eq("id", id)).data,
  ).toEqual([]);
  expect(
    (await db.from("gallery_photos").select("id").eq("gallery_id", id)).data,
  ).toEqual([]);
  expect(
    (
      await db
        .from("gallery_browser_cleanup")
        .select("kind")
        .eq("gallery_id", id)
    ).data,
  ).toEqual([{ kind: "purged_prefix" }]);
});
