import type { SupabaseClient } from "@supabase/supabase-js";
import { GALLERY_TABLES as T } from "./constants";
import { checked } from "./http";
import { GalleryError, uuid } from "./security";
import type { AdminGallery, Gallery, GalleryPhoto, GallerySet } from "./types";

export async function requireGallery(
  db: SupabaseClient,
  id: string,
): Promise<Gallery> {
  uuid.parse(id);
  const row = checked(
    await db.from(T.galleries).select("*").eq("id", id).maybeSingle(),
  );
  if (!row) throw new GalleryError("Gallery not found.", 404);
  return row as Gallery;
}
export async function galleryBySlug(
  db: SupabaseClient,
  slug: string,
): Promise<Gallery> {
  const row = checked(
    await db.from(T.galleries).select("*").eq("slug", slug).maybeSingle(),
  );
  if (!row) throw new GalleryError("Gallery unavailable.", 404);
  return row as Gallery;
}
export function adminGallery(gallery: Gallery): AdminGallery {
  const { password_hash, download_pin_hash, ...safe } = gallery;
  return {
    ...safe,
    has_password: Boolean(password_hash),
    has_download_pin: Boolean(download_pin_hash),
  };
}
export async function requirePhoto(
  db: SupabaseClient,
  galleryId: string,
  photoId: string,
): Promise<GalleryPhoto> {
  uuid.parse(photoId);
  const row = checked(
    await db
      .from(T.photos)
      .select("*")
      .eq("gallery_id", galleryId)
      .eq("id", photoId)
      .maybeSingle(),
  );
  if (!row) throw new GalleryError("Photo not found.", 404);
  return row as GalleryPhoto;
}
export async function allPhotos(
  db: SupabaseClient,
  galleryId: string,
): Promise<GalleryPhoto[]> {
  const rows: GalleryPhoto[] = [];
  for (let offset = 0; ; offset += 500) {
    const batch = checked(
      await db
        .from(T.photos)
        .select("*")
        .eq("gallery_id", galleryId)
        .order("sort_order")
        .order("id")
        .range(offset, offset + 499),
    ) as GalleryPhoto[];
    rows.push(...batch);
    if (batch.length < 500) return rows;
  }
}
export async function gallerySets(
  db: SupabaseClient,
  id: string,
): Promise<GallerySet[]> {
  return checked(
    await db
      .from(T.sets)
      .select("*")
      .eq("gallery_id", id)
      .order("sort_order")
      .order("id"),
  ) as GallerySet[];
}
export async function activity(
  db: SupabaseClient,
  galleryId: string,
  event: string,
  details: Record<string, unknown> = {},
) {
  checked(
    await db.from(T.activity).insert({ gallery_id: galleryId, event, details }),
  );
}
export function assertEditable(gallery: Gallery) {
  if (gallery.status === "deleted" || gallery.purging_at)
    throw new GalleryError("Restore this gallery before editing it.", 409);
}
