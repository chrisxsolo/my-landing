import { expect, it } from "vitest";
import sharp from "sharp";
import { publicDerivative, mergeSeo, trustedImage } from "@/lib/blog/imageSafety";
it("rotates a public derivative, strips private metadata and refuses invalid bytes", async () => {
  const original = await sharp({ create: { width: 50, height: 70, channels: 3, background: "red" } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
  const photo = await publicDerivative(original, "photo.jpg");
  const info = await sharp(photo).metadata();
  expect([info.width, info.height, info.exif]).toEqual([70, 50, undefined]);
  await expect(publicDerivative(Buffer.from("invalid"), "x.jpg")).rejects.toThrow();
});
it("keeps approved metadata, array positions and entries beyond the generated batch", () => {
  const row = {
    meta_description: "Approved",
    meta_keywords: "Tags",
    cover_image_alt: "Me",
    extra_image_urls: ["a", "b", "c"],
    extra_image_alts: ["A", "", "C"],
  };
  expect(
    mergeSeo(row, { meta_description: "Auto", cover_image_alt: "Different", extra_image_alts: ["1", "2"] }),
  ).toEqual({
    meta_description: "Approved",
    meta_keywords: "Tags",
    cover_image_alt: "Me",
    extra_image_alts: ["A", "2", "C"],
  });
});
it("only fetches public images in the configured photography bucket", () => {
  const root = "https://example.supabase.co";
  expect(trustedImage(root + "/storage/v1/object/public/grad-photos/a.jpg", root)).toBe(true);
  for (const url of [
    "https://example.com/a",
    root + "/storage/v1/object/sign/private/x",
    root + "/storage/v1/object/public/grad-photos/../private/a",
  ])
    expect(trustedImage(url, root)).toBe(false);
});
