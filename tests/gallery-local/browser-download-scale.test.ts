import { afterAll, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { db } from "./support";
import { requestArchive } from "../../lib/galleries/downloads";
import { requireGallery } from "../../lib/galleries/store";
const galleryId = randomUUID();
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.from("client_galleries").delete().eq("id", galleryId);
});
it("prepares and reuses a 501-photo browser download without putting selection IDs in a GET URL", async () => {
  vi.stubEnv("GALLERY_DOWNLOAD_MODE", "browser");
  const created = await db.from("client_galleries").insert({ id: galleryId, slug: "browser-scale-" + galleryId,
    title: "Browser scale fixture", client_name: "Local", client_email: "local@example.invalid", privacy: "unlisted" });
  expect(created.error).toBeNull();
  const photos = Array.from({ length: 501 }, (_, index) => {
    const id = randomUUID();
    return { id, gallery_id: galleryId, original_filename: `photo-${index}.jpg`,
      original_key: `galleries/${galleryId}/photos/${id}/original.jpg`, mime_type: "image/jpeg",
      size_bytes: 1, checksum: "0".repeat(64), status: "ready", width: 10, height: 10 };
  });
  expect((await db.from("gallery_photos").insert(photos)).error).toBeNull();
  const gallery = await requireGallery(db, galleryId);
  const access = { gallery, admin: true, email: "", verified: false };
  const req = new NextRequest("http://localhost:3100/api/galleries/scale/downloads?preview=1");
  const first = await requestArchive(db, req, access, { resolution: "original" });
  expect(first).toMatchObject({ mode: "browser", status: "ready" });
  expect((first as { entries: unknown[] }).entries).toHaveLength(501);
  const same = await requestArchive(db, req, access, { resolution: "original" });
  expect(same.job_id).toBe(first.job_id);
  expect((same as { entries: unknown[] }).entries).toHaveLength(501);
  // Candidate lookup must still compare selections exactly on the server.
  const different = await requestArchive(db, req, access, { resolution: "original", photo_ids: photos.slice(0, 500).map(photo => photo.id) });
  expect(different.job_id).not.toBe(first.job_id);
  expect((different as { entries: unknown[] }).entries).toHaveLength(500);
  const jobs = await db.from("gallery_jobs").select("status").eq("gallery_id", galleryId);
  expect(jobs.data).toEqual([{ status: "ready" }, { status: "ready" }]);
});
