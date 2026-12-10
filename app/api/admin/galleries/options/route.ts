import { NextRequest } from "next/server";
import { galleryRoute, galleryJson } from "@/lib/galleries/http";
import { galleryOptions } from "@/lib/galleries/create";
export function GET(req: NextRequest) {
  return galleryRoute(req, true, async (db) =>
    galleryJson(
      await galleryOptions(db, req.nextUrl.searchParams.get("q") ?? ""),
    ),
  );
}
