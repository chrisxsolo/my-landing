// ─────────────────────────────────────────────────────────────────────────────
// POST /api/admin/login   — verify password, set httpOnly session cookie
// DELETE /api/admin/login — clear session cookie (logout)
//
// Env vars required:
//   ADMIN_PASSWORD        — your admin password (not hardcoded)
//   ADMIN_SESSION_SECRET  — long random string used as the cookie value
//                           generate with: openssl rand -hex 32
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";
import { rejectForeignWrite, requireAdmin } from "@/lib/requireAdmin";
import { clientAddress } from "@/lib/invoices/publicAccess";
import { rateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

const COOKIE_NAME = "admin_session";
const COOKIE_OPTS = {
  httpOnly:  true,
  secure:    process.env.NODE_ENV === "production",
  sameSite:  "lax" as const,
  path:      "/",
  maxAge:    60 * 60 * 24 * 30, // 30 days
};

export function GET(req: NextRequest) {
  const response = requireAdmin(req) ?? NextResponse.json({ authenticated: true });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function POST(req: NextRequest) {
  const denied = rejectForeignWrite(req);
  if (denied) return denied;
  const limit = rateLimit(`admin-login:${clientAddress(req.headers)}`, 10, 60_000);
  if (!limit.ok) return NextResponse.json({ error: "Too many attempts. Wait a minute and try again." }, {
    status: 429, headers: { "Retry-After": String(limit.retryAfter), "Cache-Control": "no-store" },
  });
  let body: unknown;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }

  if (!body || typeof body !== "object" || !("password" in body) || typeof body.password !== "string") {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const adminPassword = process.env.ADMIN_PASSWORD;
  const sessionSecret = process.env.ADMIN_SESSION_SECRET;

  if (!adminPassword || !sessionSecret) {
    console.error("Missing ADMIN_PASSWORD or ADMIN_SESSION_SECRET env vars");
    return NextResponse.json({ error: "Server not configured" }, { status: 503 });
  }

  if (body.password !== adminPassword) {
    // Constant-time-ish comparison isn't strictly needed for a single-user app,
    // but returning a 401 after a brief delay reduces brute-force value.
    await new Promise(r => setTimeout(r, 300));
    return NextResponse.json({ error: "Incorrect password" }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE_NAME, sessionSecret, COOKIE_OPTS);
  return res;
}

export async function DELETE(req: NextRequest) {
  const denied = rejectForeignWrite(req);
  if (denied) return denied;
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE_NAME, "", { ...COOKIE_OPTS, maxAge: 0 });
  return res;
}
