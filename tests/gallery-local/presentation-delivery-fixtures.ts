import { expect } from "vitest";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import sharp from "sharp";
import { db, newGallery, request } from "./support";
import { getGalleryStorage } from "../../lib/galleries/storage";
import { designSchema, proofingSchema } from "../../lib/galleries/settings";
import { GALLERY_TABLES as T } from "../../lib/galleries/constants";
import { PRESETS_TABLE } from "../../lib/galleries/presets";

export const galleryIds: string[] = [];
export const presetIds: string[] = [];
const objectKeys: string[] = [];
let priorDefaultId: string | undefined;
export const presetsPath = "/api/admin/galleries/presets";
export const storagePath = "/api/admin/galleries/storage";
export const settings = {
  design: designSchema.parse({ layout: "justified", cover_style: "split" }),
  proofing: proofingSchema.parse({
    enabled: true,
    selection_mode: "exact",
    selection_limit: 5,
    deadline: "2027-05-10T12:00:00Z",
  }),
  downloads_enabled: false,
  individual_downloads: true,
  gallery_downloads: true,
  original_downloads: true,
  web_downloads: true,
};
export async function fixture(input: Record<string, unknown> = {}) {
  const gallery = await newGallery({ preset_id: "none", ...input });
  galleryIds.push(gallery.id);
  return gallery;
}
export async function readyPhoto(galleryId: string) {
  const id = randomUUID(),
    key = `galleries/${galleryId}/${id}/preview.webp`;
  const buffer = await sharp({
    create: { width: 32, height: 32, channels: 3, background: "navy" },
  })
    .webp()
    .toBuffer();
  // The first visible photograph is the automatic delivery cover.
  await getGalleryStorage().put(key, Readable.from(buffer), { contentType: "image/webp" });
  objectKeys.push(key);
  const derivatives = {
    preview: { key, bytes: buffer.length, width: 32, height: 32 },
    thumbnail: { key, bytes: 20, width: 16, height: 16 },
    web: { key, bytes: 40, width: 32, height: 32 },
    fullscreen: { key, bytes: 60, width: 32, height: 32 },
  };
  const result = await db.from(T.photos).insert({
    id,
    gallery_id: galleryId,
    original_filename: "Cover.jpg",
    original_key: `galleries/${galleryId}/${id}/original.jpg`,
    mime_type: "image/jpeg",
    size_bytes: 100,
    checksum: "a".repeat(64),
    status: "ready",
    width: 32,
    height: 32,
    uploaded_at: new Date().toISOString(),
    derivatives,
  });
  expect(result.error).toBeNull();
  return { id, bytes: 100 + buffer.length + 20 + 40 + 60 };
}
export async function draftFor(galleryId: string) {
  const result = await request(
    `/api/admin/galleries/${galleryId}/delivery`,
    "POST",
    { action: "create_draft" },
  );
  expect(result.response.status, JSON.stringify(result.data)).toBe(201);
  return result.data.draft;
}
export function draftFields(draft: Record<string, unknown>) {
  return {
    recipient: draft.recipient,
    subject: "Your edited gallery",
    message: "Thanks <Alex> & family!",
    include_cover: true,
    include_signature: false,
    expected_revision: draft.revision,
  };
}
export async function cleanupFixtures() {
  if (galleryIds.length)
    expect(
      (await db.from(T.galleries).delete().in("id", galleryIds.splice(0)))
        .error,
    ).toBeNull();
  if (presetIds.length)
    expect(
      (await db.from(PRESETS_TABLE).delete().in("id", presetIds.splice(0)))
        .error,
    ).toBeNull();
  if (priorDefaultId) {
    expect(
      (
        await db
          .from(PRESETS_TABLE)
          .update({ is_default: true })
          .eq("id", priorDefaultId)
      ).error,
    ).toBeNull();
    priorDefaultId = undefined;
  }
  await Promise.all(
    objectKeys.splice(0).map((key) => getGalleryStorage().delete(key)),
  );
}

export function rememberDefault(id: string | undefined) {
  priorDefaultId = id;
}
