import { NextRequest } from "next/server";
import { z } from "zod";
import { body, galleryJson, galleryRoute } from "@/lib/galleries/http";
import { cleanupBrowserFiles } from "@/lib/galleries/browserCleanup";
export const maxDuration = 30;
const input = z.object({ action: z.literal("cleanup_browser_files") }).strict();
export function POST(req: NextRequest) {
  return galleryRoute(req, true, async db => {
    await body(req, input);
    return galleryJson(await cleanupBrowserFiles(db));
  });
}
