import { NextRequest, after } from "next/server";
import { z } from "zod";
import { galleryRoute, galleryJson, body, checked } from "@/lib/galleries/http";
import {
  requireGallery,
  adminGallery,
  gallerySets,
} from "@/lib/galleries/store";
import {
  galleryUpdate,
  updateGallery,
  galleryAction,
  duplicateGallery,
} from "@/lib/galleries/manage";
import { shareGalleryLink } from "@/lib/galleries/shareLink";
import { schedulePurge } from "@/lib/galleries/purge";
import { GALLERY_TABLES as T } from "@/lib/galleries/constants";
import { drainGalleryTrash } from "@/lib/galleries/trashCleanup";
export const maxDuration = 60;
type Context = { params: Promise<{ id: string }> };
export function GET(req: NextRequest, ctx: Context) {
  return galleryRoute(req, true, async (db) => {
    const { id } = await ctx.params;
    const gallery = await requireGallery(db, id);
    const recent = checked(
      await db
        .from(T.activity)
        .select("id,event,details,created_at")
        .eq("gallery_id", id)
        .order("created_at", { ascending: false })
        .limit(100),
    );
    return galleryJson({
      gallery: adminGallery(gallery),
      sets: await gallerySets(db, id),
      activity: recent,
    });
  });
}
export function PATCH(req: NextRequest, ctx: Context) {
  return galleryRoute(req, true, async (db) =>
    galleryJson({
      gallery: await updateGallery(
        db,
        await requireGallery(db, (await ctx.params).id),
        await body(req, galleryUpdate),
      ),
    }),
  );
}
const actionInput = z
  .object({
    action: z.enum([
      "publish",
      "unpublish",
      "archive",
      "restore",
      "delete",
      "duplicate",
      "share",
      "purge",
    ]),
    confirmation: z.string().max(200).optional(),
    expected_updated_at: z.iso.datetime({ offset: true }).optional(),
    replace_password: z.boolean().optional(),
    slug: z
      .string()
      .min(3)
      .max(100)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .optional(),
  })
  .strict();
export function POST(req: NextRequest, ctx: Context) {
  return galleryRoute(req, true, async (db) => {
    const gallery = await requireGallery(db, (await ctx.params).id);
    const input = await body(req, actionInput);
    if (input.action === "share")
      return galleryJson(
        await shareGalleryLink(db, gallery, input.replace_password),
      );
    if (input.action === "purge")
      return galleryJson(
        await schedulePurge(db, gallery, input.confirmation),
        202,
      );
    if (input.action === "duplicate")
      return galleryJson({
        gallery: await duplicateGallery(
          db,
          gallery,
          input.slug ??
            `${gallery.slug.slice(0, 70)}-${crypto.randomUUID().slice(0, 8)}`,
        ),
      });
    const updated = await galleryAction(
      db,
      gallery,
      input.action,
      input.confirmation,
      input.expected_updated_at,
    );
    if (input.action === "delete")
      after(async () => {
        try {
          await drainGalleryTrash(db, gallery.id);
        } catch (error) {
          console.error("[gallery-trash] Background cleanup failed", error);
        }
      });
    return galleryJson({ gallery: updated });
  });
}
