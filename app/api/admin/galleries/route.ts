import { NextRequest } from "next/server";
import { galleryRoute, galleryJson, body } from "@/lib/galleries/http";
import { galleryInput } from "@/lib/galleries/security";
import { createGallery } from "@/lib/galleries/create";
import { galleryDashboard } from "@/lib/galleries/dashboard";
export const dynamic = "force-dynamic";
export function GET(req: NextRequest) {
  return galleryRoute(req, true, async (db) =>
    galleryJson(await galleryDashboard(db, req.nextUrl.searchParams)),
  );
}
export function POST(req: NextRequest) {
  return galleryRoute(req, true, async (db) =>
    galleryJson(
      { gallery: await createGallery(db, await body(req, galleryInput)) },
      201,
    ),
  );
}
