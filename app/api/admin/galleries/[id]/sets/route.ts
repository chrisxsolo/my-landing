import { NextRequest } from "next/server";
import { z } from "zod";
import { galleryRoute, galleryJson, body, checked } from "@/lib/galleries/http";
import { requireGallery, assertEditable } from "@/lib/galleries/store";
import { GALLERY_TABLES as T } from "@/lib/galleries/constants";
import { uuid } from "@/lib/galleries/security";
type Context = { params: Promise<{ id: string }> };
const input = z
  .object({
    name: z.string().trim().min(1).max(120),
    sort_order: z.number().int().optional(),
  })
  .strict();
export function POST(req: NextRequest, ctx: Context) {
  return galleryRoute(req, true, async (db) => {
    const gallery = await requireGallery(db, (await ctx.params).id);
    assertEditable(gallery);
    const set = checked(
      await db
        .from(T.sets)
        .insert({ ...(await body(req, input)), gallery_id: gallery.id })
        .select("*")
        .single(),
    );
    return galleryJson({ set }, 201);
  });
}
export function PATCH(req: NextRequest, ctx: Context) {
  return galleryRoute(req, true, async (db) => {
    const gallery = await requireGallery(db, (await ctx.params).id);
    assertEditable(gallery);
    const { id, ...changes } = await body(
      req,
      input
        .partial()
        .extend({ id: uuid, cover_photo_id: uuid.nullable().optional() })
        .strict(),
    );
    const set = checked(
      await db
        .from(T.sets)
        .update(changes)
        .eq("gallery_id", gallery.id)
        .eq("id", id)
        .select("*")
        .single(),
    );
    return galleryJson({ set });
  });
}
export function DELETE(req: NextRequest, ctx: Context) {
  return galleryRoute(req, true, async (db) => {
    const gallery = await requireGallery(db, (await ctx.params).id);
    assertEditable(gallery);
    const { id, confirm } = await body(
      req,
      z.object({ id: uuid, confirm: z.literal(true) }).strict(),
    );
    if (confirm)
      checked(
        await db
          .from(T.sets)
          .delete()
          .eq("gallery_id", gallery.id)
          .eq("id", id),
      );
    return galleryJson({ ok: true });
  });
}
