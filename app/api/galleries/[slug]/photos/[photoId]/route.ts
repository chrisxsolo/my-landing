import { NextRequest } from "next/server";
import { galleryRoute, galleryJson } from "@/lib/galleries/http";
import { authorizeGallery } from "@/lib/galleries/access";
import { authorizePhoto, photoUrl } from "@/lib/galleries/media";
export function GET(
  req: NextRequest,
  ctx: { params: Promise<{ slug: string; photoId: string }> },
) {
  return galleryRoute(req, false, async (db) => {
    const { slug, photoId } = await ctx.params;
    const access = await authorizeGallery(db, req, slug);
    const photo = await authorizePhoto(db, access.gallery, photoId);
    return galleryJson({
      preview_url: await photoUrl(photo, "preview"),
      fullscreen_url: await photoUrl(photo, "fullscreen"),
    });
  });
}
