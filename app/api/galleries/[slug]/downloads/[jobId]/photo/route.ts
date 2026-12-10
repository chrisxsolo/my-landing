import { NextRequest } from "next/server";
import { z } from "zod";
import { body, galleryRoute, galleryJson } from "@/lib/galleries/http";
import { authorizeGallery } from "@/lib/galleries/access";
import { browserArchivePhoto } from "@/lib/galleries/browserDownloads";
import { GalleryError, uuid } from "@/lib/galleries/security";
import { receiptCookie, verifyDownloadReceipt } from "@/lib/galleries/downloadReceipt";
const input = z.object({ photo_id: uuid }).strict();
export function POST(req: NextRequest, ctx: { params: Promise<{ slug: string; jobId: string }> }) {
  return galleryRoute(req, false, async db => {
    const { slug, jobId } = await ctx.params;
    const access = await authorizeGallery(db, req, slug);
    if (!access.admin && !verifyDownloadReceipt(req.cookies.get(receiptCookie(jobId))?.value, jobId, access.gallery.access_version))
      throw new GalleryError("Authorize this download again.", 403);
    return galleryJson(await browserArchivePhoto(db, access, jobId, (await body(req, input)).photo_id));
  });
}
