import { NextRequest } from "next/server";
import { galleryRoute, galleryJson } from "@/lib/galleries/http";
import { authorizeGallery } from "@/lib/galleries/access";
import { archiveStatus } from "@/lib/galleries/downloads";
import { GalleryError } from "@/lib/galleries/security";
import {
  receiptCookie,
  verifyDownloadReceipt,
} from "@/lib/galleries/downloadReceipt";
export function GET(
  req: NextRequest,
  ctx: { params: Promise<{ slug: string; jobId: string }> },
) {
  return galleryRoute(req, false, async (db) => {
    const { slug, jobId } = await ctx.params;
    const access = await authorizeGallery(db, req, slug);
    if (
      !access.admin &&
      !verifyDownloadReceipt(
        req.cookies.get(receiptCookie(jobId))?.value,
        jobId,
        access.gallery.access_version,
      )
    )
      throw new GalleryError("Authorize this download again.", 403);
    return galleryJson(await archiveStatus(db, access, jobId));
  });
}
