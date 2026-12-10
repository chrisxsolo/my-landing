import { afterEach, expect, it, vi } from "vitest";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { beginDerivatives, validateDerivativeDimensions, type BrowserAttempt } from "@/lib/galleries/browserDerivativeSchema";
import { verifyBrowserDerivative } from "@/lib/galleries/verifyBrowserDerivative";
import { galleryDownloadMode, galleryProcessingMode } from "@/lib/galleries/mode";
import type { GalleryStorage } from "@/lib/galleries/storage/types";
afterEach(() => vi.unstubAllEnvs());
const derivative = { width: 100, height: 60, bytes: 20, checksum: "0".repeat(64) };
const input = { action: "begin" as const, width: 100, height: 60, capture_date: null,
  derivatives: { fullscreen: derivative, preview: derivative, thumbnail: derivative, web: derivative } };
it("defaults both processing and downloads to browser without a queue host", () => {
  vi.stubEnv("GALLERY_PROCESSING_MODE", undefined);
  vi.stubEnv("GALLERY_DOWNLOAD_MODE", undefined);
  expect(galleryProcessingMode()).toBe("browser");
  expect(galleryDownloadMode()).toBe("browser");
  vi.stubEnv("GALLERY_PROCESSING_MODE", "invalid");
  expect(galleryProcessingMode).toThrow(/browser or worker/);
});
it("requires all four bounded derivative declarations and rejects client storage keys", () => {
  expect(beginDerivatives.safeParse(input).success).toBe(true);
  expect(beginDerivatives.safeParse({ ...input, derivatives: { ...input.derivatives, web: undefined } }).success).toBe(false);
  expect(beginDerivatives.safeParse({ ...input, key: "other" }).success).toBe(false);
  expect(beginDerivatives.safeParse({ ...input, derivatives: { ...input.derivatives, web: { ...derivative, bytes: 11 * 1024 * 1024 } } }).success).toBe(false);
});
it("rejects oversized source dimensions, enlargement, and changed aspect ratios", () => {
  expect(() => validateDerivativeDimensions(input)).not.toThrow();
  expect(() => validateDerivativeDimensions({ ...input, width: 20_000, height: 20_000 })).toThrow(/megapixels/);
  expect(() => validateDerivativeDimensions({ ...input, derivatives: { ...input.derivatives, web: { ...derivative, width: 101 } } })).toThrow(/dimensions/);
});
async function fixture(withExif = false) {
  let source = sharp({ create: { width: 100, height: 60, channels: 3, background: "red" } }).webp();
  if (withExif) source = source.withExif({ IFD0: { Artist: "private" } });
  const buffer = await source.toBuffer();
  const expected: BrowserAttempt["derivatives"]["preview"] = { key: "key", width: 100, height: 60,
    bytes: buffer.length, checksum: createHash("sha256").update(buffer).digest("hex") };
  const storage = { head: async () => ({ key: "key", bytes: buffer.length, contentType: "image/webp" }),
    get: async () => Readable.from(buffer) } as unknown as GalleryStorage;
  return { storage, expected, buffer };
}
it("verifies derivative bytes and checksum before accepting dimensions", async () => {
  const { storage, expected } = await fixture();
  await expect(verifyBrowserDerivative(storage, "preview", expected)).resolves.toBeUndefined();
  await expect(verifyBrowserDerivative(storage, "preview", { ...expected, bytes: expected.bytes + 1 })).rejects.toThrow(/size/);
  await expect(verifyBrowserDerivative(storage, "preview", { ...expected, checksum: "0".repeat(64) })).rejects.toThrow(/checksum/);
  await expect(verifyBrowserDerivative(storage, "preview", { ...expected, width: 200 })).rejects.toThrow(/dimensions/);
});
it("rejects private EXIF even when a trusted browser declared a valid checksum", async () => {
  const { storage, expected } = await fixture(true);
  await expect(verifyBrowserDerivative(storage, "preview", expected)).rejects.toThrow(/metadata/);
});
