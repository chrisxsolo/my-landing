import { NextRequest } from "next/server";
import { z } from "zod";
import { galleryRoute, galleryJson, body } from "@/lib/galleries/http";
import { requireGallery } from "@/lib/galleries/store";
import { uploadAction } from "@/lib/galleries/uploads";
const input = z
  .object({
    action: z.enum(["resume", "complete", "cancel", "sign_part"]),
    part_number: z.number().int().min(1).max(10000).optional(),
  })
  .strict();
export function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string; photoId: string }> },
) {
  return galleryRoute(req, true, async (db) => {
    const { id, photoId } = await ctx.params;
    return galleryJson(
      await uploadAction(
        db,
        await requireGallery(db, id),
        photoId,
        await body(req, input),
      ),
    );
  });
}
