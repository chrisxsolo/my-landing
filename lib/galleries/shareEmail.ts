import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { editableDelivery } from "./delivery";
import {
  deliveryBusiness,
  readDeliveryCover,
  deliveryMime,
} from "./deliveryMessage";
import { renderGalleryShareEmail } from "./shareEmailTemplate";
import { openPassword } from "./sharePassword";
import {
  sharePassword,
  saveSharePreview,
  requireShareEmail,
  claimShareEmail,
  shareEmailFields,
} from "./shareEmailStore";
import { galleryEmailTokens, deliverGalleryEmail } from "./shareEmailSend";
import { GalleryError } from "./security";
import type { Gallery } from "./types";
export async function previewGalleryEmail(
  db: SupabaseClient,
  gallery: Gallery,
  fields: z.infer<typeof shareEmailFields>,
  origin: string,
) {
  editableDelivery(gallery);
  if (!z.email().safeParse(gallery.client_email).success)
    throw new GalleryError("Add the client’s email in gallery settings first.");
  const [secret, business, cover] = await Promise.all([
    sharePassword(db, gallery),
    deliveryBusiness(db),
    readDeliveryCover(db, gallery, true),
  ]);
  const content = renderGalleryShareEmail(
    gallery,
    { ...fields, password: secret.password },
    origin,
    business,
    cover
      ? `data:${cover.mime};base64,${cover.content.toString("base64")}`
      : undefined,
  );
  const email = await saveSharePreview(
    db,
    gallery,
    fields,
    secret.password,
    secret.hash,
  );
  return {
    id: email.id,
    recipient: email.recipient,
    password: secret.password,
    replaces_password: secret.replaces,
    ...content,
  };
}
export async function sendGalleryEmail(
  db: SupabaseClient,
  gallery: Gallery,
  id: string,
  origin: string,
) {
  const email = await requireShareEmail(db, gallery.id, id);
  if (email.status === "sent")
    return { outcome: "already_sent", recipient: email.recipient };
  if (!["draft", "failed"].includes(email.status))
    throw new GalleryError(
      "This email may already have been sent. Check Gmail Sent before preparing another email.",
      409,
    );
  editableDelivery(gallery);
  const tokens = await galleryEmailTokens(email.recipient, gallery.is_practice);
  const [business, cover] = await Promise.all([
    deliveryBusiness(db),
    readDeliveryCover(db, gallery, true),
  ]);
  const password = openPassword(gallery.id, email.password_ciphertext);
  const content = renderGalleryShareEmail(
    gallery,
    { message: email.message, password },
    origin,
    business,
    cover ? "cid:gallery-cover" : undefined,
  );
  const raw = Buffer.from(
    deliveryMime(tokens.email, email, content, cover),
  ).toString("base64url");
  const claimed = await claimShareEmail(db, gallery.id, id);
  if (claimed === "already_sent")
    return { outcome: "already_sent", recipient: email.recipient };
  return deliverGalleryEmail(db, email, raw, tokens);
}
