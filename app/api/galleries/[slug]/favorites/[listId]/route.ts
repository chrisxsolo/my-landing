import { NextRequest } from "next/server";
import { authorizeGallery } from "@/lib/galleries/access";
import { galleryRoute, galleryJson, body } from "@/lib/galleries/http";
import { GalleryError, uuid } from "@/lib/galleries/security";
import { favoriteActionSchema } from "@/lib/galleries/proofing/schema";
import {
  proofingRpc,
  requireFavoriteList,
} from "@/lib/galleries/proofing/store";
import { readOwner, ownerHash } from "@/lib/galleries/proofing/owner";
type Context = { params: Promise<{ slug: string; listId: string }> };
export function PATCH(req: NextRequest, ctx: Context) {
  return galleryRoute(req, false, async (db) => {
    const { slug, listId } = await ctx.params;
    const { gallery, admin } = await authorizeGallery(db, req, slug);
    if (admin)
      throw new GalleryError("Preview does not change client favorites.", 403);
    uuid.parse(listId);
    const owner = readOwner(req, gallery.id);
    if (!owner) throw new GalleryError("Favorite list not found.", 404);
    const input = await body(req, favoriteActionSchema);
    await proofingRpc(db, "gallery_favorite_change", {
      p_gallery: gallery.id,
      p_list: listId,
      p_owner: ownerHash(owner),
      p_input: input,
    });
    return galleryJson({
      list: await requireFavoriteList(db, gallery.id, listId, ownerHash(owner)),
    });
  });
}
