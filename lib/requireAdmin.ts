// ─────────────────────────────────────────────────────────────────────────────
// lib/requireAdmin.ts
//
// Drop-in auth check for protected API route handlers.
// Replaces middleware.ts to avoid Next.js 16 webpack/edge-runtime issues.
//
// Usage (at the top of any protected route handler):
//
//   const deny = requireAdmin(req);
//   if (deny) return deny;          // returns 401 JSON if unauthorized
//
// ─────────────────────────────────────────────────────────────────────────────

import { type NextRequest, NextResponse } from "next/server";
import { isValidAdminSession } from "@/lib/adminAuthShared";

/** Browsers supply Origin on unsafe requests. Keep cookie checks for all clients. */
export function rejectForeignWrite(req: NextRequest): NextResponse | null {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return null;
  const origin = req.headers.get("origin");
  if ((origin !== null && origin !== req.nextUrl.origin) || req.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  }
  return null;
}

export function requireAdmin(req: NextRequest): NextResponse | null {
  const session = req.cookies.get("admin_session")?.value;
  const secret  = process.env.ADMIN_SESSION_SECRET;

  if (!isValidAdminSession(session, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return rejectForeignWrite(req);
}
