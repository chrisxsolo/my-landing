import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { body, checked, galleryJson, galleryRoute } from "@/lib/galleries/http";
import { requireGallery } from "@/lib/galleries/store";
import { createInvite } from "@/lib/galleries/access";
import { uuid, GalleryError } from "@/lib/galleries/security";
import {
  DELIVERY_TABLE,
  deliveryFields,
  requireDelivery,
  updateDelivery,
} from "@/lib/galleries/delivery";
import {
  previewDelivery,
  exportDelivery,
  gmailDeliveryDraft,
} from "@/lib/galleries/deliveryExport";
type Context = { params: Promise<{ id: string; draftId: string }> };
export function GET(req: NextRequest, ctx: Context) {
  return galleryRoute(req, true, async (db) => {
    const { id, draftId } = await ctx.params;
    uuid.parse(draftId);
    const gallery = await requireGallery(db, id),
      draft = await requireDelivery(db, id, draftId);
    if (req.nextUrl.searchParams.get("format") === "eml")
      return new NextResponse(
        await exportDelivery(db, gallery, draft, req.nextUrl.origin),
        {
          headers: {
            "Content-Type": "message/rfc822",
            "Content-Disposition":
              'attachment; filename="gallery-delivery-draft.eml"',
            "Cache-Control": "private, no-store",
            "Referrer-Policy": "no-referrer",
          },
        },
      );
    return galleryJson({
      draft,
      preview: await previewDelivery(db, gallery, draft, req.nextUrl.origin),
    });
  });
}
export function PATCH(req: NextRequest, ctx: Context) {
  return galleryRoute(req, true, async (db) => {
    const { id, draftId } = await ctx.params;
    uuid.parse(draftId);
    const input = await body(
      req,
      deliveryFields.extend({ expected_revision: z.number().int().positive() }),
    );
    const { expected_revision, ...fields } = input;
    return galleryJson({
      draft: await updateDelivery(
        db,
        await requireGallery(db, id),
        await requireDelivery(db, id, draftId),
        fields,
        expected_revision,
      ),
    });
  });
}
export function POST(req: NextRequest, ctx: Context) {
  return galleryRoute(req, true, async (db) => {
    const { id, draftId } = await ctx.params;
    uuid.parse(draftId);
    const input = await body(
      req,
      z
        .object({
          action: z.enum(["refresh_link", "gmail_draft"]),
          expected_revision: z.number().int().positive(),
          confirmation: z.string().optional(),
        })
        .strict(),
    );
    const gallery = await requireGallery(db, id),
      draft = await requireDelivery(db, id, draftId);
    if (input.action === "gmail_draft") {
      if (input.confirmation !== "CREATE DRAFT ONLY")
        throw new GalleryError("Confirm draft creation first.");
      return galleryJson(
        await gmailDeliveryDraft(
          db,
          gallery,
          draft,
          req.nextUrl.origin,
          input.expected_revision,
        ),
      );
    }
    if (draft.gmail_state !== "not_created")
      throw new GalleryError(
        "Create a new draft; this one already has a Gmail request.",
        409,
      );
    const invite = await createInvite(db, gallery);
    const saved = checked(
      await db
        .from(DELIVERY_TABLE)
        .update({
          access_path: invite.path,
          access_version: gallery.access_version,
          link_expires_at: new Date(Date.now() + 14 * 86400_000).toISOString(),
          revision: input.expected_revision + 1,
          updated_at: new Date().toISOString(),
        })
        .eq("id", draftId)
        .eq("revision", input.expected_revision)
        .eq("gmail_state", "not_created")
        .select("*")
        .maybeSingle(),
    );
    if (!saved)
      throw new GalleryError(
        "The draft changed. Reload before refreshing its link.",
        409,
      );
    return galleryJson({ draft: saved });
  });
}
