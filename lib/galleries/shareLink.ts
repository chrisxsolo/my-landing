import type { SupabaseClient } from "@supabase/supabase-js";
import type { Gallery } from "./types";
import { editableDelivery } from "./delivery";
import { sharePassword } from "./shareEmailStore";
import { openPassword, sealPassword } from "./sharePassword";
import { GalleryError } from "./security";

export async function shareGalleryLink(
  db: SupabaseClient,
  gallery: Gallery,
  replacePassword = false,
) {
  editableDelivery(gallery);
  const secret = await sharePassword(db, gallery);
  const path = `/gallery/${gallery.slug}`;
  if (gallery.privacy === "password" && !secret.replaces)
    return { path, password: secret.password };
  // Legacy manual passwords were stored only as a one-way hash. Keep them
  // working until the photographer explicitly chooses to replace them.
  if (gallery.privacy === "password" && secret.replaces && !replacePassword)
    return { path, password: null };
  const result = await db.rpc("gallery_share_password", {
    p_gallery: gallery.id,
    p_updated_at: gallery.updated_at,
    p_access_version: gallery.access_version,
    p_hash: secret.hash,
    p_ciphertext: sealPassword(gallery.id, secret.password),
  });
  if (result.error)
    throw new GalleryError(
      result.error.code === "P0001"
        ? result.error.message
        : "Could not prepare the gallery password. Please retry.",
      409,
    );
  return {
    path: `/gallery/${result.data.slug}`,
    password: openPassword(gallery.id, result.data.password_ciphertext),
  };
}
