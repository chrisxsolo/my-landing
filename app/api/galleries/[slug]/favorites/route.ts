import { NextRequest } from "next/server";
import { GalleryError } from "@/lib/galleries/security";
import { authorizeGallery, rateLimit } from "@/lib/galleries/access";
import { galleryRoute, galleryJson, body } from "@/lib/galleries/http";
import { proofingSchema } from "@/lib/galleries/settings";
import { createFavoriteSchema } from "@/lib/galleries/proofing/schema";
import {
  favoriteLists,
  proofingRpc,
  requireFavoriteList,
} from "@/lib/galleries/proofing/store";
import {
  newOwner,
  readOwner,
  ownerHash,
  setOwnerCookie,
} from "@/lib/galleries/proofing/owner";
type Context = { params: Promise<{ slug: string }> };
export function GET(req: NextRequest, ctx: Context) {
  return galleryRoute(req, false, async (db) => {
    const { gallery, admin } = await authorizeGallery(
      db,
      req,
      (await ctx.params).slug,
    );
    const owner = admin ? null : readOwner(req, gallery.id);
    return galleryJson({
      lists: await favoriteLists(
        db,
        gallery.id,
        owner ? ownerHash(owner) : null,
      ),
      settings: proofingSchema.parse(gallery.proofing ?? {}),
    });
  });
}
export function POST(req: NextRequest, ctx: Context) {
  return galleryRoute(req, false, async (db) => {
    const { gallery, admin } = await authorizeGallery(
      db,
      req,
      (await ctx.params).slug,
    );
    if (admin)
      throw new GalleryError("Preview does not change client favorites.", 403);
    const input = await body(req, createFavoriteSchema);
    await rateLimit(db, req, gallery, "favorite_list", 30);
    const owner = readOwner(req, gallery.id) ?? newOwner();
    const id = await proofingRpc(db, "gallery_favorite_create", {
      p_gallery: gallery.id,
      p_owner: ownerHash(owner),
      p_name: input.name,
      p_email: input.email ?? "",
    });
    const response = galleryJson(
      { list: await requireFavoriteList(db, gallery.id, id, ownerHash(owner)) },
      201,
    );
    setOwnerCookie(response, gallery.id, owner);
    return response;
  });
}
