import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { checked } from "./http";
import { editableDelivery } from "./delivery";
import { GalleryError, hashSecret } from "./security";
import {
  generateCollectionPassword,
  openPassword,
  sealPassword,
} from "./sharePassword";
import type { Gallery } from "./types";
const SHARE_SECRETS_TABLE = "gallery_share_secrets";
export const EMAIL_SHARES_TABLE = "gallery_email_shares";
export const shareEmailFields = z
  .object({
    subject: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .regex(/^[^\r\n]+$/),
    message: z.string().trim().min(1).max(10000),
  })
  .strict();
export interface GalleryEmailShare extends z.infer<typeof shareEmailFields> {
  id: string;
  gallery_id: string;
  recipient: string;
  password_ciphertext: string;
  password_hash: string;
  access_version: number;
  gallery_revision: number;
  gallery_updated_at: string;
  status: "draft" | "sending" | "sent" | "failed" | "uncertain";
  gmail_message_id: string | null;
  created_at: string;
  sent_at: string | null;
}
export async function sharePassword(db: SupabaseClient, gallery: Gallery) {
  if (gallery.privacy === "password" && gallery.password_hash) {
    const current = checked(
      await db
        .from(SHARE_SECRETS_TABLE)
        .select("password_ciphertext")
        .eq("gallery_id", gallery.id)
        .eq("password_hash", gallery.password_hash)
        .maybeSingle(),
    );
    if (current)
      return {
        password: openPassword(gallery.id, current.password_ciphertext),
        hash: gallery.password_hash,
        replaces: false,
      };
    const saved = checked(
      await db
        .from(EMAIL_SHARES_TABLE)
        .select("password_ciphertext")
        .eq("gallery_id", gallery.id)
        .eq("password_hash", gallery.password_hash)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    );
    if (saved)
      return {
        password: openPassword(gallery.id, saved.password_ciphertext),
        hash: gallery.password_hash,
        replaces: false,
      };
  }
  const password = generateCollectionPassword();
  return {
    password,
    hash: await hashSecret(password),
    replaces: !!gallery.password_hash,
  };
}
export async function saveSharePreview(
  db: SupabaseClient,
  gallery: Gallery,
  fields: z.infer<typeof shareEmailFields>,
  password: string,
  hash: string,
) {
  editableDelivery(gallery);
  const recipient = z.email().parse(gallery.client_email.trim());
  return checked(
    await db
      .from(EMAIL_SHARES_TABLE)
      .insert({
        gallery_id: gallery.id,
        recipient,
        ...fields,
        password_ciphertext: sealPassword(gallery.id, password),
        password_hash: hash,
        access_version: gallery.access_version,
        gallery_revision: gallery.revision,
        gallery_updated_at: gallery.updated_at,
      })
      .select("*")
      .single(),
  ) as GalleryEmailShare;
}
export async function requireShareEmail(
  db: SupabaseClient,
  galleryId: string,
  id: string,
) {
  const row = checked(
    await db
      .from(EMAIL_SHARES_TABLE)
      .select("*")
      .eq("gallery_id", galleryId)
      .eq("id", id)
      .maybeSingle(),
  );
  if (!row)
    throw new GalleryError(
      "Email preview not found. Preview your email first.",
      404,
    );
  return row as GalleryEmailShare;
}
export async function claimShareEmail(
  db: SupabaseClient,
  galleryId: string,
  id: string,
) {
  const result = await db.rpc("gallery_email_claim", {
    p_gallery: galleryId,
    p_email: id,
  });
  if (result.error)
    throw new GalleryError(
      result.error.code === "P0001"
        ? result.error.message
        : "Could not prepare this email. Nothing was sent.",
      409,
    );
  return result.data as "claimed" | "already_sent";
}
