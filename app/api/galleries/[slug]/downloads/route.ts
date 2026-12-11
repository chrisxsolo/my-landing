import { NextRequest } from "next/server";
import { galleryRoute, galleryJson, body } from "@/lib/galleries/http";
import { authorizeGallery } from "@/lib/galleries/access";
import { downloadInput, requestArchive } from "@/lib/galleries/downloads";
import {
  downloadReceipt,
  receiptCookie,
} from "@/lib/galleries/downloadReceipt";
// Up to 10,000 UUIDs plus download options, without raising other route limits.
const DOWNLOAD_BODY_MAX_BYTES = 400_000;
export function POST(
  req: NextRequest,
  ctx: { params: Promise<{ slug: string }> },
) {
  return galleryRoute(req, false, async (db) => {
    const access = await authorizeGallery(db, req, (await ctx.params).slug);
    const job = await requestArchive(
      db,
      req,
      access,
      await body(req, downloadInput, DOWNLOAD_BODY_MAX_BYTES),
    );
    const response = galleryJson(job, 202);
    response.cookies.set(
      receiptCookie(job.job_id),
      downloadReceipt(job.job_id, access.gallery.access_version),
      {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 3600,
      },
    );
    return response;
  });
}
