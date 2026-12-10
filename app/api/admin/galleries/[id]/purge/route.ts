import { NextRequest } from "next/server";
import { z } from "zod";
import { galleryRoute, galleryJson, body } from "@/lib/galleries/http";
import { requireGallery } from "@/lib/galleries/store";
import { continueBrowserPurge } from "@/lib/galleries/browserPurge";
export const maxDuration = 30;
const input = z.object({ action: z.literal("continue") }).strict();
export function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  return galleryRoute(req, true, async db => {
    await body(req, input);
    return galleryJson(await continueBrowserPurge(db, await requireGallery(db, (await ctx.params).id)));
  });
}
