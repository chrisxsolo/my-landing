import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { galleryRoute } from "@/lib/galleries/http";
import { requireGallery } from "@/lib/galleries/store";
import { uuid } from "@/lib/galleries/security";
import { requireFavoriteList } from "@/lib/galleries/proofing/store";
import { exportFavorites } from "@/lib/galleries/proofing/export";
export function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string; listId: string }> },
) {
  return galleryRoute(req, true, async (db) => {
    const { id, listId } = await ctx.params;
    const gallery = await requireGallery(db, id);
    uuid.parse(listId);
    const format = z
      .enum(["filenames", "lightroom", "csv"])
      .parse(req.nextUrl.searchParams.get("format") ?? "filenames");
    const list = await requireFavoriteList(db, gallery.id, listId, null, true);
    return new NextResponse(exportFavorites(list, format), {
      headers: {
        "Content-Type":
          format === "csv"
            ? "text/csv; charset=utf-8"
            : "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="favorites-${list.id}.${format === "csv" ? "csv" : "txt"}"`,
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex, nofollow",
        "Referrer-Policy": "no-referrer",
      },
    });
  });
}
