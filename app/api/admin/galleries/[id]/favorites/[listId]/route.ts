import { NextRequest } from "next/server";
import { galleryRoute, galleryJson, body } from "@/lib/galleries/http";
import { requireGallery } from "@/lib/galleries/store";
import { uuid } from "@/lib/galleries/security";
import { adminFavoriteActionSchema } from "@/lib/galleries/proofing/schema";
import {
  proofingRpc,
  requireFavoriteList,
} from "@/lib/galleries/proofing/store";
export function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string; listId: string }> },
) {
  return galleryRoute(req, true, async (db) => {
    const { id, listId } = await ctx.params;
    const gallery = await requireGallery(db, id);
    uuid.parse(listId);
    const input = await body(req, adminFavoriteActionSchema);
    const set = await proofingRpc(db, "gallery_favorite_admin", {
      p_gallery: gallery.id,
      p_list: listId,
      p_input: input,
    });
    return galleryJson({
      list: await requireFavoriteList(db, gallery.id, listId, null, true),
      ...(set ? { set } : {}),
    });
  });
}
