import { NextRequest } from "next/server";
import { galleryRoute, galleryJson } from "@/lib/galleries/http";
import { authorizeGallery } from "@/lib/galleries/access";
import { publicGallery } from "@/lib/galleries/media";
import { recordGalleryVisit } from "@/lib/galleries/reporting";
export function GET(
  req: NextRequest,
  ctx: { params: Promise<{ slug: string }> },
) {
  return galleryRoute(req, false, async (db) => {
    const access = await authorizeGallery(db, req, (await ctx.params).slug);
    const response = galleryJson({
      gallery: await publicGallery(db, access.gallery),
      preview: access.admin,
    });
    await recordGalleryVisit(db, req, response, access);
    return response;
  });
}
