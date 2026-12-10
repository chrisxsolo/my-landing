import sharp from "sharp";
import { createReadStream } from "node:fs";
import { open, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import type { Derivative } from "../types";
import { captureDate } from "./captureDate";
import { derivativeSizes } from "./imageSettings";
export class PermanentGalleryError extends Error {}
export interface ImageExpectation {
  mimeType: string;
  bytes: number;
  checksum: string;
}
export interface ImageResult {
  width: number;
  height: number;
  checksum: string;
  mime_type: string;
  capture_date: string | null;
  derivatives: Record<
    Derivative,
    { path: string; bytes: number; width: number; height: number }
  >;
}
export async function checksumFile(path: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}
async function inspect(path: string, expected: ImageExpectation) {
  const file = await open(path, "r");
  const magic = Buffer.alloc(12);
  try {
    await file.read(magic, 0, 12, 0);
  } finally {
    await file.close();
  }
  const mime = magic.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
    ? "image/jpeg"
    : magic
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      ? "image/png"
      : magic.toString("ascii", 0, 4) === "RIFF" &&
          magic.toString("ascii", 8, 12) === "WEBP"
        ? "image/webp"
        : null;
  if (mime !== expected.mimeType)
    throw new PermanentGalleryError(
      "Image magic does not match declared MIME type",
    );
  if ((await stat(path)).size !== expected.bytes)
    throw new PermanentGalleryError("Original size mismatch");
  const checksum = await checksumFile(path);
  if (expected.checksum && checksum !== expected.checksum)
    throw new PermanentGalleryError("Original checksum mismatch");
  const m = await sharp(path, {
    limitInputPixels: 100_000_000,
    failOn: "warning",
  }).metadata();
  if (!m.width || !m.height || (m.pages ?? 1) > 1)
    throw new PermanentGalleryError("Invalid dimensions or animated image");
  return { m, checksum, mime };
}
export async function processImage(
  path: string,
  outputDir: string,
  expected: ImageExpectation,
): Promise<ImageResult> {
  const { m, checksum, mime } = await inspect(path, expected);
  const rotated = (m.orientation ?? 1) >= 5;
  const width = rotated ? m.height! : m.width!;
  const height = rotated ? m.width! : m.height!;
  const entries = await sequentialDerivatives(path, outputDir);
  return {
    width,
    height,
    checksum,
    mime_type: mime,
    capture_date: captureDate(m.exif),
    derivatives: Object.fromEntries(entries) as ImageResult["derivatives"],
  };
}
async function sequentialDerivatives(path: string, outputDir: string) {
  const entries: [Derivative, ImageResult["derivatives"][Derivative]][] = [];
  for (const [kind, size] of derivativeSizes()) {
    const target = join(
      outputDir,
      `${kind}.${kind === "web" ? "jpg" : "webp"}`,
    );
    const image = sharp(path, {
      limitInputPixels: 100_000_000,
      failOn: "warning",
    })
      .rotate()
      .resize({
        width: size,
        height: size,
        fit: "inside",
        withoutEnlargement: true,
      })
      .toColourspace("srgb");
    const info = await (
      kind === "web"
        ? image.jpeg({ quality: 90, mozjpeg: true })
        : image.webp({ quality: kind === "thumbnail" ? 80 : 85 })
    ).toFile(target);
    entries.push([
      kind,
      {
        path: target,
        bytes: info.size,
        width: info.width,
        height: info.height,
      },
    ]);
  }
  return entries;
}
