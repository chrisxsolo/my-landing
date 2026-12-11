import { NextRequest } from "next/server";
import { z } from "zod";
import {
  body,
  galleryJson,
  galleryRoute,
  galleryDb,
  galleryFailure,
} from "@/lib/galleries/http";
import { maintainGalleryStorage } from "@/lib/galleries/trashCleanup";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
const input = z.object({ action: z.literal("cleanup_browser_files") }).strict();
export function POST(req: NextRequest) {
  return galleryRoute(req, true, async (db) => {
    await body(req, input);
    return galleryJson(await maintainGalleryStorage(db));
  });
}
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`)
    return galleryJson({ error: "Unauthorized" }, 401);
  if (process.env.VERCEL_ENV === "preview")
    return galleryJson(
      { error: "Preview deployments cannot clean production storage." },
      409,
    );
  try {
    return galleryJson(await maintainGalleryStorage(galleryDb()));
  } catch (error) {
    return galleryFailure(error);
  }
}
