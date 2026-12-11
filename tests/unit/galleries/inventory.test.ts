import { expect, it } from "vitest";
import { fakeSupabase } from "../support/fakeSupabase";
import { auditGalleryObjects, referencedKeys } from "@/lib/galleries/maintenance";

const photo = { id: "a", status: "ready", original_key: "original", size_bytes: 120,
  derivatives: { preview: { key: "preview", bytes: 20 } } };
const expired = "2020-01-01T12:00:00Z";
const db = () => fakeSupabase({
  gallery_photos: [photo, { id: "b", status: "failed", original_key: "failed", derivatives: {} },
    { id: "c", status: "uploading", original_key: "upload", derivatives: {},
      browser_attempt: { expires_at: expired, derivatives: { web: { key: "attempt", bytes: 42 } } } }],
  gallery_jobs: [{ id: "job", status: "ready", expires_at: expired, result: { parts: [{ key: "zip", bytes: 10 }] } },
    { id: "stuck", status: "running", lease_until: expired, result: {} }],
}, { serverCap: 1 });
const storage = {
  async *list() {
    yield { key: "preview", bytes: 12, contentType: "image/webp" };
    yield { key: "unknown", bytes: 2, contentType: "image/jpeg" };
    yield { key: "attempt", bytes: 42, contentType: "image/jpeg" };
  },
};
it("protects every reference, including incomplete work beyond the server row limit", async () => {
  expect(await referencedKeys(db().client)).toEqual(new Set(["original", "preview", "failed", "upload", "attempt", "zip"]));
});
it("separates missing committed assets, wrong sizes, incomplete work and unknown objects", async () => {
  const fixture = db();
  expect(await auditGalleryObjects(fixture.client, storage)).toMatchObject({
    bytes: 56, objectCount: 3, missing: ["original"],
    mismatched: [{ key: "preview", expected: 20, actual: 12 }],
    unreferenced: [{ key: "unknown", bytes: 2 }],
    failedPhotos: ["b"], expiredAttempts: ["c"], expiredArchives: ["job"], stalledJobs: ["stuck"],
  });
  expect(fixture.ops).toHaveLength(0);
});
