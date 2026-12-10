import { NextRequest } from "next/server";
import { galleryRoute, galleryJson, body } from "@/lib/galleries/http";
import { authorizeGallery } from "@/lib/galleries/access";
import { downloadInput, singleDownload } from "@/lib/galleries/downloads";
export function POST(
  req: NextRequest,
  ctx: { params: Promise<{ slug: string; photoId: string }> },
) {
  return galleryRoute(req, false, async (db) => {
    const { slug, photoId } = await ctx.params;
    const access = await authorizeGallery(db, req, slug);
    return galleryJson(
      await singleDownload(
        db,
        req,
        access,
        photoId,
        await body(req, downloadInput),
      ),
    );
  });
}
