import { NextRequest } from "next/server";
import { z } from "zod";
import { checked, galleryJson, galleryRoute } from "@/lib/galleries/http";
import { requireGallery } from "@/lib/galleries/store";
import { GALLERY_TABLES } from "@/lib/galleries/constants";
export function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  return galleryRoute(req, true, async (db) => {
    const { id } = await ctx.params;
    await requireGallery(db, id);
    const offset = z.coerce
      .number()
      .int()
      .min(0)
      .parse(req.nextUrl.searchParams.get("offset") ?? 0);
    const events =
      checked(
        await db
          .from(GALLERY_TABLES.activity)
          .select("id,event,details,created_at")
          .eq("gallery_id", id)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(offset, offset + 49),
      ) ?? [];
    const summary = checked(
      await db.rpc("gallery_activity_summary", { p_gallery: id }),
    );
    return galleryJson({
      events,
      summary,
      next: events.length === 50 ? offset + 50 : null,
    });
  });
}
