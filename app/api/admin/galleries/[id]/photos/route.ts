import { NextRequest } from "next/server";
import { z } from "zod";
import { galleryRoute, galleryJson, body, checked } from "@/lib/galleries/http";
import { requireGallery, assertEditable } from "@/lib/galleries/store";
import { uploadInput, uuid } from "@/lib/galleries/security";
import { startUpload } from "@/lib/galleries/uploads";
import { photoUrl } from "@/lib/galleries/media";
import { GALLERY_TABLES as T } from "@/lib/galleries/constants";
import type { GalleryPhoto } from "@/lib/galleries/types";
type Context = { params: Promise<{ id: string }> };
export function GET(req: NextRequest, ctx: Context) {
  return galleryRoute(req, true, async (db) => {
    const gallery = await requireGallery(db, (await ctx.params).id);
    const offset = z.coerce
      .number()
      .int()
      .min(0)
      .parse(req.nextUrl.searchParams.get("offset") ?? 0);
    const result = await db
      .from(T.photos)
      .select("*", { count: "exact" })
      .eq("gallery_id", gallery.id)
      .order("sort_order")
      .order("id")
      .range(offset, offset + 99);
    const rows = checked(result) as GalleryPhoto[];
    const photos = await Promise.all(
      rows.map(async (p) => ({
        ...p,
        thumbnail_url: await photoUrl(p, "thumbnail"),
      })),
    );
    const memberships = photos.length
      ? checked(
          await db
            .from(T.photoSets)
            .select("set_id,photo_id")
            .eq("gallery_id", gallery.id)
            .in(
              "photo_id",
              photos.map((p) => p.id),
            ),
        )
      : [];
    return galleryJson({
      photos,
      memberships,
      total: result.count ?? 0,
      next: (result.count ?? 0) > offset + 100 ? offset + 100 : null,
    });
  });
}
export function POST(req: NextRequest, ctx: Context) {
  return galleryRoute(req, true, async (db) =>
    galleryJson(
      await startUpload(
        db,
        await requireGallery(db, (await ctx.params).id),
        await body(req, uploadInput),
      ),
      201,
    ),
  );
}
const organizeInput = z
  .object({
    action: z.enum(["hide", "show", "move", "copy", "reorder"]),
    photo_ids: z.array(uuid).min(1).max(2000),
    set_id: uuid.nullable().optional(),
  })
  .strict();
export function PATCH(req: NextRequest, ctx: Context) {
  return galleryRoute(req, true, async (db) => {
    const gallery = await requireGallery(db, (await ctx.params).id);
    assertEditable(gallery);
    const input = await body(req, organizeInput);
    checked(
      await db.rpc("gallery_organize", {
        p_gallery: gallery.id,
        p_action: input.action,
        p_photos: input.photo_ids,
        p_set: input.set_id ?? null,
      }),
    );
    return galleryJson({ ok: true });
  });
}
