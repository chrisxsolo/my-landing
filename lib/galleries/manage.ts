import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { GALLERY_TABLES as T } from "./constants";
import { checked } from "./http";
import { GalleryError, hashSecret } from "./security";
import { galleryUpdate } from "./updateSchema";
export { galleryUpdate } from "./updateSchema";
import { activity, adminGallery, assertEditable, requireGallery, requirePhoto } from "./store";
import type { Gallery } from "./types";

export async function updateGallery(
  db: SupabaseClient,
  gallery: Gallery,
  input: z.infer<typeof galleryUpdate>,
) {
  assertEditable(gallery);
  const {
    password,
    download_pin,
    clear_password,
    clear_download_pin,
    ...fields
  } = input;
  await validateChanges(db, gallery, fields);
  const password_hash = clear_password
    ? null
    : password
      ? await hashSecret(password)
      : gallery.password_hash;
  if (
    (fields.privacy ?? gallery.privacy) === "password" &&
    !password_hash &&
    gallery.status === "published"
  )
    throw new GalleryError(
      "Set a password before publishing a password-protected gallery.",
    );
  const row = checked(
    await db
      .from(T.galleries)
      .update({
        ...fields,
        ...(clear_password || password ? { password_hash } : {}),
        ...(clear_download_pin || download_pin ? {
          download_pin_hash: clear_download_pin ? null : await hashSecret(download_pin!),
        } : {}),
      })
      .eq("id", gallery.id)
      .select("*")
      .single(),
  ) as Gallery;
  await activity(db, gallery.id, "settings_updated");
  return adminGallery(row);
}
export async function galleryAction(
  db: SupabaseClient,
  gallery: Gallery,
  action: string,
  confirmation?: string,
  expectedUpdatedAt?: string,
) {
  if (expectedUpdatedAt && expectedUpdatedAt !== gallery.updated_at)
    throw new GalleryError("Gallery changed. Refresh before undoing this action.", 409);
  if (
    ["delete", "archive", "purge"].includes(action) &&
    confirmation !== gallery.title
  )
    throw new GalleryError("Type the gallery title to confirm.");
  if (action === "delete") {
    checked(await db.rpc("gallery_trash_and_purge", { p_gallery: gallery.id, p_title: confirmation }));
    return adminGallery(await requireGallery(db, gallery.id));
  }
  if (action === "restore" && gallery.purging_at)
    throw new GalleryError("Permanent deletion has started. This gallery cannot be restored.", 409);
  if (action === "publish") await validatePublish(db, gallery);
  const statuses = {
    publish: "published",
    unpublish: "draft",
    archive: "archived",
    restore: "draft",
  } as const;
  if (!(action in statuses)) throw new GalleryError("Unknown gallery action.");
  if (gallery.status === "deleted" && action !== "restore")
    throw new GalleryError("Restore this gallery before changing it.", 409);
  let query = db.from(T.galleries).update({
    status: statuses[action as keyof typeof statuses], deleted_at: null,
  }).eq("id", gallery.id);
  if (expectedUpdatedAt) query = query.eq("updated_at", expectedUpdatedAt);
  const row = checked(await query.select("*").maybeSingle()) as Gallery | null;
  if (!row) throw new GalleryError("Gallery changed. Refresh before undoing this action.", 409);
  await activity(db, gallery.id, action);
  return adminGallery(row);
}
export async function duplicateGallery(
  db: SupabaseClient,
  gallery: Gallery,
  slug: string,
) {
  const settings = Object.fromEntries(
    Object.entries(gallery).filter(
      ([key]) => !["id", "created_at", "updated_at"].includes(key),
    ),
  );
  const copy = checked(
    await db
      .from(T.galleries)
      .insert({
        ...settings,
        slug,
        title: `${gallery.title.slice(0, 150)} — copy`,
        status: "draft",
        cover_photo_id: null,
        deleted_at: null,
        purging_at: null,
        revision: 1,
        access_version: 1,
      })
      .select("*")
      .single(),
  ) as Gallery;
  const sets =
    checked(
      await db
        .from(T.sets)
        .select("name,sort_order")
        .eq("gallery_id", gallery.id),
    ) ?? [];
  if (sets.length)
    checked(
      await db
        .from(T.sets)
        .insert(sets.map((s) => ({ ...s, gallery_id: copy.id }))),
    );
  await activity(db, copy.id, "structure_duplicated", {
    source_gallery_id: gallery.id,
  });
  return adminGallery(copy);
}

async function validateChanges(
  db: SupabaseClient,
  gallery: Gallery,
  fields: z.infer<typeof galleryUpdate>,
) {
  if (
    gallery.is_practice &&
    ((fields.client_email !== undefined &&
      fields.client_email !== gallery.client_email) ||
      (fields.client_name !== undefined &&
        fields.client_name !== gallery.client_name))
  ) {
    throw new GalleryError(
      "Practice galleries must keep the designated practice client.",
      403,
    );
  }
  if (fields.cover_photo_id) {
    const photo = await requirePhoto(db, gallery.id, fields.cover_photo_id);
    if (photo.status !== "ready" || photo.hidden)
      throw new GalleryError(
        "Choose a ready, visible photograph for the cover.",
      );
  }
}

async function validatePublish(db: SupabaseClient, gallery: Gallery) {
  assertEditable(gallery);
  if (gallery.privacy === "password" && !gallery.password_hash)
    throw new GalleryError("Set a gallery password first.");
  if (gallery.expires_at && Date.parse(gallery.expires_at) <= Date.now())
    throw new GalleryError("Change the expired date before publishing.");
  const photos =
    checked(
      await db
        .from(T.photos)
        .select("id")
        .eq("gallery_id", gallery.id)
        .eq("status", "ready")
        .eq("hidden", false)
        .limit(1),
    ) ?? [];
  if (!photos.length)
    throw new GalleryError(
      "Upload at least one ready photograph before publishing.",
      409,
    );
}
