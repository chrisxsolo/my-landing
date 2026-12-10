import { NextRequest } from "next/server";
import { z } from "zod";
import { body, checked, galleryJson, galleryRoute } from "@/lib/galleries/http";
import { requireGallery } from "@/lib/galleries/store";
import { DELIVERY_TABLE, createDelivery } from "@/lib/galleries/delivery";
type Context = { params: Promise<{ id: string }> };
export function GET(req: NextRequest, ctx: Context) {
  return galleryRoute(req, true, async (db) => {
    const { id } = await ctx.params;
    await requireGallery(db, id);
    return galleryJson({
      drafts: checked(
        await db
          .from(DELIVERY_TABLE)
          .select("*")
          .eq("gallery_id", id)
          .order("created_at", { ascending: false })
          .limit(50),
      ),
    });
  });
}
export function POST(req: NextRequest, ctx: Context) {
  return galleryRoute(req, true, async (db) => {
    await body(req, z.object({ action: z.literal("create_draft") }).strict());
    return galleryJson(
      {
        draft: await createDelivery(
          db,
          await requireGallery(db, (await ctx.params).id),
        ),
      },
      201,
    );
  });
}
