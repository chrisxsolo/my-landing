import { NextRequest } from "next/server";
import { z } from "zod";
import { galleryRoute, galleryJson } from "@/lib/galleries/http";
import { authorizeGallery } from "@/lib/galleries/access";
import { publicPhotos } from "@/lib/galleries/media";
import { uuid } from "@/lib/galleries/security";
export function GET(
  req: NextRequest,
  ctx: { params: Promise<{ slug: string }> },
) {
  return galleryRoute(req, false, async (db) => {
    const access = await authorizeGallery(db, req, (await ctx.params).slug);
    const offset = z.coerce
      .number()
      .int()
      .min(0)
      .parse(req.nextUrl.searchParams.get("offset") ?? 0);
    const set = req.nextUrl.searchParams.get("set_id");
    if (set) uuid.parse(set);
    return galleryJson(await publicPhotos(db, access.gallery, offset, set));
  });
}
