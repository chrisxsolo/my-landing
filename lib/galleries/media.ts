import type { SupabaseClient } from "@supabase/supabase-js";
import { designSchema, proofingSchema } from "./settings";
import {
  GALLERY_PAGE_SIZE,
  GALLERY_TABLES as T,
  MEDIA_TTL_SECONDS,
} from "./constants";
import { checked } from "./http";
import { GalleryError } from "./security";
import { getGalleryStorage } from "./storage";
import { gallerySets, requirePhoto } from "./store";
import type {
  Gallery,
  GalleryPhoto,
  PublicGallery,
  PublicPhoto,
} from "./types";

export async function photoUrl(
  photo: GalleryPhoto,
  version: "thumbnail" | "preview" | "fullscreen",
) {
  const derivative = photo.derivatives[version];
  if (photo.status !== "ready" || !derivative) return null;
  return getGalleryStorage().signGet(derivative.key, {
    expiresIn: MEDIA_TTL_SECONDS,
  });
}
export async function publicGallery(
  db: SupabaseClient,
  gallery: Gallery,
): Promise<PublicGallery> {
  const cover = await galleryCover(db, gallery);
  return {
    id: gallery.id,
    design: designSchema.parse(gallery.design ?? {}),
    proofing: proofingSchema.parse(gallery.proofing ?? {}),
    title: gallery.title,
    slug: gallery.slug,
    session_date: gallery.session_date,
    expires_at: gallery.expires_at,
    welcome_message: gallery.welcome_message,
    is_practice: gallery.is_practice,
    cover_url:
      cover && !cover.hidden ? await photoUrl(cover, "fullscreen") : null,
    sets: await gallerySets(db, gallery.id),
    downloads_enabled: gallery.downloads_enabled,
    individual_downloads: gallery.individual_downloads,
    gallery_downloads: gallery.gallery_downloads,
    original_downloads: gallery.original_downloads,
    web_downloads: gallery.web_downloads,
    has_download_pin: Boolean(gallery.download_pin_hash),
    require_download_email: gallery.require_download_email,
  };
}
export async function galleryCover(db: SupabaseClient, gallery: Gallery) {
  if (gallery.cover_photo_id) {
    const selected = checked(
      await db
        .from(T.photos)
        .select("*")
        .eq("gallery_id", gallery.id)
        .eq("id", gallery.cover_photo_id)
        .maybeSingle(),
    ) as GalleryPhoto | null;
    if (
      selected?.status === "ready" &&
      !selected.hidden &&
      selected.derivatives.fullscreen
    )
      return selected;
  }
  return checked(
    await db
      .from(T.photos)
      .select("*")
      .eq("gallery_id", gallery.id)
      .eq("status", "ready")
      .eq("hidden", false)
      .order("sort_order")
      .order("id")
      .limit(1)
      .maybeSingle(),
  ) as GalleryPhoto | null;
}
export async function publicPhotos(
  db: SupabaseClient,
  gallery: Gallery,
  offset: number,
  setId?: string | null,
) {
  const select = setId ? "*,gallery_photo_sets!inner(set_id)" : "*";
  let query = db
    .from(T.photos)
    .select(select)
    .eq("gallery_id", gallery.id)
    .eq("status", "ready")
    .eq("hidden", false);
  if (setId) query = query.eq("gallery_photo_sets.set_id", setId);
  const rows = checked(
    await query
      .order("sort_order")
      .order("id")
      .range(offset, offset + GALLERY_PAGE_SIZE),
  ) as unknown as GalleryPhoto[];
  const photos: PublicPhoto[] = await Promise.all(
    rows.slice(0, GALLERY_PAGE_SIZE).map(async (p) => ({
      id: p.id,
      filename: p.original_filename,
      width: p.width ?? 1,
      height: p.height ?? 1,
      preview_url: (await photoUrl(p, "preview")) ?? "",
      fullscreen_url: (await photoUrl(p, "fullscreen")) ?? "",
    })),
  );
  return {
    photos,
    next: rows.length > GALLERY_PAGE_SIZE ? offset + GALLERY_PAGE_SIZE : null,
  };
}
export async function authorizePhoto(
  db: SupabaseClient,
  gallery: Gallery,
  id: string,
) {
  const photo = await requirePhoto(db, gallery.id, id);
  if (photo.status !== "ready" || photo.hidden)
    throw new GalleryError("Photo unavailable.", 404);
  return photo;
}
