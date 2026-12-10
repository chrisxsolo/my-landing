import { galleryProcessingMode } from "./mode";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checked } from "./http";
import { GalleryError } from "./security";
import type { Gallery } from "./types";
export async function schedulePurge(
  db: SupabaseClient,
  gallery: Gallery,
  confirmation: string | undefined,
) {
  if (confirmation !== `PERMANENTLY DELETE ${gallery.title}`)
    throw new GalleryError(
      "Type PERMANENTLY DELETE followed by the gallery title to confirm.",
    );
  const days = Number(process.env.GALLERY_TRASH_DAYS ?? 30);
  if (!Number.isInteger(days) || days < 1 || days > 365)
    throw new GalleryError(
      "Trash retention must be between 1 and 365 days.",
      503,
    );
  if (
    gallery.status !== "deleted" ||
    !gallery.deleted_at ||
    Date.parse(gallery.deleted_at) > Date.now() - days * 86400_000
  ) {
    throw new GalleryError(
      `Keep this gallery in Trash for at least ${days} days before permanent deletion.`,
      409,
    );
  }
  const id = checked(
    await db.rpc(galleryProcessingMode() === "browser" ? "gallery_begin_browser_purge" : "gallery_schedule_purge", {
      p_gallery: gallery.id,
      p_days: days,
    }),
  );
  return { job_id: id, status: galleryProcessingMode() === "browser" ? "purging" : "queued", requires_continuation: galleryProcessingMode() === "browser" };
}
