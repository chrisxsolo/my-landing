import { NextRequest } from "next/server";
import { galleryRoute, galleryJson } from "@/lib/galleries/http";
import { requireGallery } from "@/lib/galleries/store";
import { proofingSchema } from "@/lib/galleries/settings";
import { favoriteLists } from "@/lib/galleries/proofing/store";
export function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  return galleryRoute(req, true, async (db) => {
    const gallery = await requireGallery(db, (await ctx.params).id);
    return galleryJson({
      lists: await favoriteLists(db, gallery.id, null, true),
      settings: proofingSchema.parse(gallery.proofing ?? {}),
    });
  });
}
