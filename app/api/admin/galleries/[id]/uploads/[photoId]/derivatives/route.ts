import { NextRequest } from "next/server";
import { galleryRoute, galleryJson, body } from "@/lib/galleries/http";
import { requireGallery } from "@/lib/galleries/store";
import { browserDerivativeAction, derivativeActionInput } from "@/lib/galleries/browserDerivatives";
export const maxDuration = 60;
export function POST(req: NextRequest, ctx: { params: Promise<{ id: string; photoId: string }> }) {
  return galleryRoute(req, true, async db => {
    const { id, photoId } = await ctx.params;
    return galleryJson(await browserDerivativeAction(db, await requireGallery(db, id), photoId, await body(req, derivativeActionInput)));
  });
}
