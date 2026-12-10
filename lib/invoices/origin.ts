// Server-only: the site address client links are built on.

import type { NextRequest } from "next/server";

/** The live site. Links meant for the signed-in photographer always point here. */
export const LIVE_ORIGIN = "https://www.soloxsnaps.com";

/** The live site in production; on a preview or a development machine, the address the request itself came to. */
export function siteOriginFor(req: NextRequest): string {
  return process.env.VERCEL_ENV === "production" ? LIVE_ORIGIN : req.nextUrl.origin;
}
