import { createHash } from "node:crypto";
import sharp from "sharp";
import type { GalleryStorage } from "./storage/types";
import type { Derivative } from "./types";
import { GalleryError } from "./security";
import { MAX_DERIVATIVE_BYTES, type BrowserAttempt } from "./browserDerivativeSchema";
export async function verifyBrowserDerivative(
  storage: GalleryStorage, kind: Derivative, expected: BrowserAttempt["derivatives"][Derivative],
) {
  const mime = kind === "web" ? "image/jpeg" : "image/webp";
  const head = await storage.head(expected.key);
  if (!head || head.bytes !== expected.bytes || head.contentType !== mime)
    throw new GalleryError(`The ${kind} upload is missing or has the wrong size or type.`, 409);
  const stream = await storage.get(expected.key);
  const chunks: Buffer[] = [];
  let bytes = 0;
  try {
    for await (const chunk of stream) {
      bytes += chunk.length;
      if (bytes > MAX_DERIVATIVE_BYTES || bytes > expected.bytes)
        throw new GalleryError("Derivative exceeds its declared size.", 409);
      chunks.push(Buffer.from(chunk));
    }
  } finally { stream.destroy(); }
  const buffer = Buffer.concat(chunks);
  if (bytes !== expected.bytes || createHash("sha256").update(buffer).digest("hex") !== expected.checksum)
    throw new GalleryError(`The ${kind} checksum does not match.`, 409);
  let metadata;
  try { metadata = await sharp(buffer, { limitInputPixels: 100_000_000 }).metadata(); }
  catch { throw new GalleryError(`The ${kind} file is not a valid image.`, 409); }
  if (metadata.format !== (kind === "web" ? "jpeg" : "webp") ||
      metadata.width !== expected.width || metadata.height !== expected.height ||
      (metadata.pages ?? 1) !== 1 || metadata.exif || metadata.xmp || metadata.iptc ||
      (metadata.orientation !== undefined && metadata.orientation !== 1))
    throw new GalleryError(`The ${kind} dimensions, format, or private metadata are invalid.`, 409);
}
