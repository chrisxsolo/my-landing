import type { SupabaseClient } from "@supabase/supabase-js";
import { getValidTokens } from "@/lib/gmailTokens";
import { fetchGmailSignature } from "@/lib/gmailSignature";
import { checked } from "./http";
import { GalleryError } from "./security";
import { activity } from "./store";
import type { Gallery } from "./types";
import {
  DELIVERY_TABLE,
  assertDraftCurrent,
  isDeliveryStale,
  type DeliveryDraft,
} from "./delivery";
import {
  deliveryBusiness,
  readDeliveryCover,
  renderDelivery,
  deliveryMime,
} from "./deliveryMessage";
export async function previewDelivery(
  db: SupabaseClient,
  gallery: Gallery,
  draft: DeliveryDraft,
  origin: string,
) {
  const business = await deliveryBusiness(db);
  const cover = await readDeliveryCover(db, gallery, draft.include_cover);
  const rendered = renderDelivery(
    gallery,
    draft,
    origin,
    business,
    cover
      ? `data:${cover.mime};base64,${cover.content.toString("base64")}`
      : undefined,
  );
  return {
    ...rendered,
    cover_included: !!cover,
    stale: isDeliveryStale(gallery, draft),
  };
}
export async function exportDelivery(
  db: SupabaseClient,
  gallery: Gallery,
  draft: DeliveryDraft,
  origin: string,
) {
  assertDraftCurrent(gallery, draft);
  const business = await deliveryBusiness(db);
  const cover = await readDeliveryCover(db, gallery, draft.include_cover);
  const content = renderDelivery(
    gallery,
    draft,
    origin,
    business,
    cover ? "cid:gallery-cover" : undefined,
  );
  return deliveryMime(business.email || "SoloXSnaps", draft, content, cover);
}
export async function gmailDeliveryDraft(
  db: SupabaseClient,
  gallery: Gallery,
  draft: DeliveryDraft,
  origin: string,
  revision: number,
) {
  assertDraftCurrent(gallery, draft);
  if (draft.revision !== revision)
    throw new GalleryError("Reload the saved draft before exporting.", 409);
  if (draft.gmail_state === "created")
    return { draft_id: draft.gmail_draft_id };
  if (draft.gmail_state !== "not_created")
    throw new GalleryError(
      "Check Gmail Drafts before creating another copy. The earlier request may have completed.",
      409,
    );
  const tokens = await getValidTokens();
  if (!tokens)
    throw new GalleryError(
      "Connect Gmail in the CRM before creating a Gmail draft.",
      409,
    );
  const [business, cover, signature] = await Promise.all([
    deliveryBusiness(db),
    readDeliveryCover(db, gallery, draft.include_cover),
    draft.include_signature ? fetchGmailSignature(tokens.access_token) : null,
  ]);
  const content = renderDelivery(
    gallery,
    draft,
    origin,
    business,
    cover ? "cid:gallery-cover" : undefined,
    signature,
  );
  const raw = Buffer.from(
    deliveryMime(tokens.email, draft, content, cover),
  ).toString("base64url");
  const claimed = checked(
    await db
      .from(DELIVERY_TABLE)
      .update({ gmail_state: "creating" })
      .eq("id", draft.id)
      .eq("revision", revision)
      .eq("gmail_state", "not_created")
      .select("id")
      .maybeSingle(),
  );
  if (!claimed)
    throw new GalleryError(
      "Another request is preparing this Gmail draft.",
      409,
    );
  return createGmailCopy(db, gallery.id, draft.id, raw, tokens.access_token);
}
async function createGmailCopy(
  db: SupabaseClient,
  galleryId: string,
  draftId: string,
  raw: string,
  token: string,
) {
  try {
    const response = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/drafts",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ message: { raw } }),
        signal: AbortSignal.timeout(30000),
      },
    );
    if (!response.ok) {
      if (response.status >= 500 || response.status === 408)
        throw new Error(`Gmail outcome ambiguous (${response.status})`);
      checked(
        await db
          .from(DELIVERY_TABLE)
          .update({ gmail_state: "not_created" })
          .eq("id", draftId),
      );
      throw new GalleryError(
        `Gmail rejected the draft (${response.status}). Nothing was sent.`,
        502,
      );
    }
    const data = await response.json();
    if (typeof data.id !== "string")
      throw new Error("Gmail returned no draft identifier");
    checked(
      await db
        .from(DELIVERY_TABLE)
        .update({
          gmail_state: "created",
          gmail_draft_id: data.id,
          gmail_message_id: data.message?.id ?? null,
        })
        .eq("id", draftId),
    );
    await activity(db, galleryId, "gmail_draft_created", { draft_id: draftId });
    return { draft_id: data.id };
  } catch (error) {
    if (!(error instanceof GalleryError)) {
      checked(
        await db
          .from(DELIVERY_TABLE)
          .update({ gmail_state: "uncertain" })
          .eq("id", draftId)
          .eq("gmail_state", "creating"),
      );
      console.error(
        "[gallery delivery] Gmail draft outcome uncertain",
        error instanceof Error ? error.message : "Request failed",
      );
      throw new GalleryError(
        "The Gmail draft result could not be confirmed. Check Gmail Drafts before retrying. Nothing was sent by this workflow.",
        502,
      );
    }
    throw error;
  }
}
