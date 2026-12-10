import { NextRequest } from "next/server";
import { z } from "zod";
import { galleryRoute, body } from "@/lib/galleries/http";
import { openGallery } from "@/lib/galleries/access";
const input = z
  .object({
    password: z.string().max(128).optional(),
    token: z.string().max(128).optional(),
  })
  .strict();
export function POST(
  req: NextRequest,
  ctx: { params: Promise<{ slug: string }> },
) {
  return galleryRoute(req, false, async (db) =>
    openGallery(db, req, (await ctx.params).slug, await body(req, input)),
  );
}
