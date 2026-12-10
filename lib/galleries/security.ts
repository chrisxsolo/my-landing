import { randomBytes, scrypt as derive, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { DEFAULT_MAX_UPLOAD_BYTES, GALLERY_MIME_TYPES } from "./constants";
import type { Gallery } from "./types";

const scrypt = promisify(derive);
export class GalleryError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function canOpenGallery(
  gallery: Pick<Gallery, "status" | "expires_at">,
  now = Date.now(),
): boolean {
  return (
    gallery.status === "published" &&
    (!gallery.expires_at || Date.parse(gallery.expires_at) > now)
  );
}
export async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const hash = (await scrypt(secret, salt, 64)) as Buffer;
  return `scrypt:${salt}:${hash.toString("hex")}`;
}
export async function verifySecret(
  secret: string,
  encoded: string | null,
): Promise<boolean> {
  if (!encoded || secret.length > 256) return false;
  const [algorithm, salt, expected] = encoded.split(":");
  if (
    algorithm !== "scrypt" ||
    !/^[a-f0-9]{32}$/.test(salt ?? "") ||
    !/^[a-f0-9]{128}$/.test(expected ?? "")
  )
    return false;
  return timingSafeEqual(
    (await scrypt(secret, salt, 64)) as Buffer,
    Buffer.from(expected, "hex"),
  );
}
export function safeFilename(filename: string): string {
  if (
    !filename.trim() ||
    filename.length > 240 ||
    /[\\/\x00-\x1f\x7f]/.test(filename) ||
    filename === "." ||
    filename === ".."
  ) {
    throw new GalleryError(
      "Use a filename without paths or control characters.",
    );
  }
  return filename;
}
export const uuid = z.uuid();
const date = z.iso.date().nullable().default(null);
export const galleryInput = z
  .object({
    preset_id: z.string().max(100).optional(),
    title: z.string().trim().min(1).max(160),
    slug: z
      .string()
      .min(3)
      .max(100)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    client_name: z.string().trim().max(160).default(""),
    client_email: z.union([z.email(), z.literal("")]).default(""),
    client_session_id: uuid.nullable().default(null),
    inquiry_id: z.number().int().positive().nullable().default(null),
    session_date: date,
    location: z.string().max(300).default(""),
    category: z.string().max(100).default(""),
    welcome_message: z.string().max(3000).default(""),
    privacy: z
      .enum(["client_only", "password", "unlisted", "public"])
      .default("client_only"),
    password: z.string().min(8).max(128).optional(),
    download_pin: z.string().min(4).max(128).optional(),
    is_practice: z.boolean().default(false),
    expires_at: z.iso.datetime({ offset: true }).nullable().default(null),
    downloads_enabled: z.boolean().default(true),
    individual_downloads: z.boolean().default(true),
    gallery_downloads: z.boolean().default(true),
    original_downloads: z.boolean().default(true),
    web_downloads: z.boolean().default(true),
    require_download_email: z.boolean().default(false),
  })
  .strict();
export type GalleryInput = z.infer<typeof galleryInput>;
export function parseGalleryInput(input: unknown): GalleryInput {
  return galleryInput.parse(input);
}
export const uploadInput = z
  .object({
    filename: z.string().transform(safeFilename),
    mime_type: z.enum(GALLERY_MIME_TYPES),
    size_bytes: z.number().int().positive(),
    checksum: z.string().regex(/^[a-f0-9]{64}$/),
    allow_duplicate: z.boolean().default(false),
  })
  .strict();
export function validateUpload(input: unknown) {
  const parsed = uploadInput.parse(input);
  const limit = Number(
    process.env.GALLERY_MAX_UPLOAD_BYTES ?? DEFAULT_MAX_UPLOAD_BYTES,
  );
  if (!Number.isSafeInteger(limit) || limit < 1)
    throw new GalleryError(
      "Upload size limit is not configured correctly.",
      503,
    );
  if (parsed.size_bytes > limit)
    throw new GalleryError(
      `Photo exceeds the ${Math.round(limit / 1024 / 1024)} MB upload limit.`,
      413,
    );
  return parsed;
}
