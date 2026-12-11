import { expect, it } from "vitest";
import { galleryStorageDashboard } from "@/lib/galleries/storage/dashboard";
it("links to the configured R2 bucket without returning storage credentials", () => {
  const account = "a".repeat(32);
  const result = galleryStorageDashboard({
    GALLERY_STORAGE_DRIVER: "r2",
    GALLERY_R2_ENDPOINT: `https://${account}.r2.cloudflarestorage.com`,
    GALLERY_R2_BUCKET: "client-photos",
    GALLERY_R2_SECRET_ACCESS_KEY: "private",
  });
  expect(result).toEqual({
    provider: "Cloudflare R2",
    bucket: "client-photos",
    url: `https://dash.cloudflare.com/${account}/r2/default/buckets/client-photos`,
  });
  expect(JSON.stringify(result)).not.toContain("private");
});
it("does not advertise R2 for local storage", () => {
  expect(
    galleryStorageDashboard({ GALLERY_STORAGE_DRIVER: "local" }),
  ).toBeNull();
});
