import { NextRequest } from "next/server";
import { z } from "zod";
import { body, galleryJson, galleryRoute } from "@/lib/galleries/http";
import { requireGallery } from "@/lib/galleries/store";
import {
  previewGalleryEmail,
  sendGalleryEmail,
} from "@/lib/galleries/shareEmail";
import { shareEmailFields } from "@/lib/galleries/shareEmailStore";
const inputSchema = z.discriminatedUnion("action", [
  shareEmailFields.extend({ action: z.literal("preview") }).strict(),
  z.object({ action: z.literal("send"), email_id: z.uuid() }).strict(),
]);
export function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  return galleryRoute(req, true, async (db) => {
    const input = await body(req, inputSchema);
    const gallery = await requireGallery(db, (await ctx.params).id);
    return galleryJson(
      input.action === "preview"
        ? await previewGalleryEmail(
            db,
            gallery,
            { subject: input.subject, message: input.message },
            req.nextUrl.origin,
          )
        : await sendGalleryEmail(
            db,
            gallery,
            input.email_id,
            req.nextUrl.origin,
          ),
    );
  });
}
