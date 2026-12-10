import { NextRequest } from "next/server";
import { galleryRoute, galleryJson } from "@/lib/galleries/http";
import { authorizeGallery } from "@/lib/galleries/access";
import { publicGallery } from "@/lib/galleries/media";
export function GET(
  req: NextRequest,
  ctx: { params: Promise<{ slug: string }> },
) {
  return galleryRoute(req, false, async (db) => {
    const access = await authorizeGallery(db, req, (await ctx.params).slug);
    return galleryJson({
      gallery: await publicGallery(db, access.gallery),
      preview: access.admin,
    });
  });
}
