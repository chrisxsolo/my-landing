import { expect } from "vitest";
import { randomUUID } from "node:crypto";
import { db, newGallery, publish, request } from "./support";
export async function fixture(settings: Record<string, unknown> = {}) {
  const gallery = await newGallery({ privacy: "unlisted" });
  const policy = {
    favorites_enabled: true,
    enabled: true,
    notes_enabled: true,
    selection_mode: "maximum",
    selection_limit: 2,
    ...settings,
  };
  expect(
    (
      await db
        .from("client_galleries")
        .update({ proofing: policy })
        .eq("id", gallery.id)
    ).error,
  ).toBeNull();
  const photos = [0, 1, 2].map((n) => ({
    id: randomUUID(),
    gallery_id: gallery.id,
    original_filename: `Select-${n}.jpg`,
    original_key: `test/${randomUUID()}`,
    mime_type: "image/jpeg",
    size_bytes: 100,
    checksum: "a".repeat(64),
    status: "ready",
  }));
  expect((await db.from("gallery_photos").insert(photos)).error).toBeNull();
  await publish(gallery.id);
  const base = `/api/galleries/${gallery.slug}/favorites`;
  const created = await request(
    base,
    "POST",
    { name: "First", email: "same@example.invalid" },
    "",
  );
  expect(created.response.status).toBe(201);
  const cookie = created.response.headers.get("set-cookie")!.split(";")[0];
  return { gallery, photos, policy, base, list: created.data.list, cookie };
}
export async function change(
  f: Awaited<ReturnType<typeof fixture>>,
  action: string,
  extra: Record<string, unknown> = {},
  revision = f.list.revision,
  cookie = f.cookie,
) {
  const result = await request(
    `${f.base}/${f.list.id}`,
    "PATCH",
    { action, expected_revision: revision, ...extra },
    cookie,
  );
  if (result.response.ok) f.list = result.data.list;
  return result;
}
