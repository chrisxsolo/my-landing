import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { checked } from "./http";
import { activity } from "./store";
import { createInvite } from "./access";
import { GalleryError, canOpenGallery } from "./security";
import type { Gallery } from "./types";
export const DELIVERY_TABLE = "gallery_delivery_drafts";
export const deliveryFields = z
  .object({
    recipient: z.email().max(254),
    subject: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .regex(/^[^\r\n]+$/),
    message: z.string().trim().min(1).max(10000),
    include_cover: z.boolean(),
    include_signature: z.boolean(),
  })
  .strict();
export interface DeliveryDraft extends z.infer<typeof deliveryFields> {
  id: string;
  gallery_id: string;
  access_path: string;
  access_version: number;
  link_expires_at: string;
  gmail_draft_id: string | null;
  gmail_message_id: string | null;
  gmail_state: "not_created" | "creating" | "created" | "uncertain";
  revision: number;
  created_at: string;
  updated_at: string;
}
export function editableDelivery(gallery: Gallery) {
  if (!canOpenGallery(gallery))
    throw new GalleryError(
      "Publish an available gallery before preparing delivery.",
      409,
    );
}
export function isDeliveryStale(gallery: Gallery, draft: DeliveryDraft) {
  return (
    draft.access_version !== gallery.access_version ||
    !(Date.parse(draft.link_expires_at) > Date.now()) ||
    new URL(draft.access_path, "https://gallery.invalid").pathname !==
      `/gallery/${gallery.slug}`
  );
}
export function assertDraftCurrent(gallery: Gallery, draft: DeliveryDraft) {
  editableDelivery(gallery);
  if (isDeliveryStale(gallery, draft))
    throw new GalleryError(
      "Refresh this draft’s access link before exporting it.",
      409,
    );
}
export async function createDelivery(db: SupabaseClient, gallery: Gallery) {
  editableDelivery(gallery);
  if (!gallery.client_email)
    throw new GalleryError("Add the client email in gallery settings first.");
  const invite = await createInvite(db, gallery);
  const row = checked(
    await db
      .from(DELIVERY_TABLE)
      .insert({
        gallery_id: gallery.id,
        recipient: gallery.client_email,
        subject: `Your photographs are ready — ${gallery.title}`,
        message: `Hi ${gallery.client_name.split(" ")[0] || "there"},\n\nYour gallery is ready! Thank you for letting me be part of your session. Take your time, explore your photographs, and enjoy these moments.\n\nI hope you love them!`,
        access_path: invite.path,
        access_version: gallery.access_version,
        link_expires_at: new Date(Date.now() + 14 * 86400_000).toISOString(),
      })
      .select("*")
      .single(),
  ) as DeliveryDraft;
  await activity(db, gallery.id, "delivery_draft_created", {
    draft_id: row.id,
  });
  return row;
}
export async function requireDelivery(
  db: SupabaseClient,
  galleryId: string,
  id: string,
) {
  const row = checked(
    await db
      .from(DELIVERY_TABLE)
      .select("*")
      .eq("gallery_id", galleryId)
      .eq("id", id)
      .maybeSingle(),
  );
  if (!row) throw new GalleryError("Delivery draft not found.", 404);
  return row as DeliveryDraft;
}
export async function updateDelivery(
  db: SupabaseClient,
  gallery: Gallery,
  draft: DeliveryDraft,
  input: z.infer<typeof deliveryFields>,
  revision: number,
) {
  editableDelivery(gallery);
  if (
    gallery.is_practice &&
    input.recipient.toLowerCase() !== gallery.client_email.toLowerCase()
  )
    throw new GalleryError(
      "Practice delivery stays addressed to the practice inbox.",
      403,
    );
  if (draft.gmail_state !== "not_created")
    throw new GalleryError(
      "This draft has a Gmail copy. Create a new draft to avoid conflicting versions.",
      409,
    );
  const saved = checked(
    await db
      .from(DELIVERY_TABLE)
      .update({
        ...input,
        revision: revision + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", draft.id)
      .eq("revision", revision)
      .eq("gmail_state", "not_created")
      .select("*")
      .maybeSingle(),
  );
  if (!saved)
    throw new GalleryError("The draft changed. Reload it before saving.", 409);
  await activity(db, gallery.id, "delivery_draft_saved", {
    draft_id: draft.id,
  });
  return saved as DeliveryDraft;
}
