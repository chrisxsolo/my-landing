// ─────────────────────────────────────────────────────────────────────────────
// GET /api/gmail/auth
//
// Kicks off the Google OAuth 2.0 flow. Redirects the browser to Google's
// consent screen requesting gmail.send, gmail.readonly and gmail.compose (the
// last one only so follow-up DRAFTS can be created; see lib/inquiryFollowUp).
//
// Requires env vars:
//   GOOGLE_CLIENT_ID
//   NEXT_PUBLIC_SITE_URL  (e.g. https://soloxsnaps.com)
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { requireAdmin } from "@/lib/requireAdmin";
import { getValidTokens } from "@/lib/gmailTokens";

export const dynamic = "force-dynamic";

const RECONNECT_PARAM = "reconnect";

export async function GET(req: NextRequest) {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

  // Auth check — if cookie is missing, redirect to admin login page instead of
  // dumping raw JSON in the browser (which confused the user before).
  const deny = requireAdmin(req);
  if (deny) {
    return NextResponse.redirect(`${siteUrl}/admin?tab=inquiries&gmail=auth_required`);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;

  if (!clientId) {
    return NextResponse.redirect(`${siteUrl}/admin?tab=inquiries&gmail=error`);
  }

  // If valid tokens (with a working refresh token) already exist, skip OAuth
  // entirely — no need to make the user re-authorize when they're already connected.
  // ?reconnect=1 goes through consent anyway: it is how an existing connection
  // picks up a scope added later (gmail.compose, for follow-up drafts).
  const forceReconnect = req.nextUrl.searchParams.get(RECONNECT_PARAM) === "1";
  try {
    const existing = forceReconnect ? null : await getValidTokens();
    if (existing) {
      return NextResponse.redirect(`${siteUrl}/admin?tab=inquiries&gmail=connected`);
    }
  } catch {
    // Couldn't read tokens — proceed to OAuth below
  }

  const redirectUri = `${siteUrl}/api/gmail/callback`;

  // Generate a random state value to prevent CSRF attacks on the OAuth callback
  const state = randomBytes(16).toString("hex");

  const params = new URLSearchParams({
    client_id:     clientId,
    redirect_uri:  redirectUri,
    response_type: "code",
    scope: [
      "https://www.googleapis.com/auth/gmail.send",
      "https://www.googleapis.com/auth/gmail.readonly",
      // Create DRAFTS for the 48-hour follow-up (lib/inquiryFollowUp). gmail.send
      // cannot create a draft; this scope is used for drafts.create only.
      "https://www.googleapis.com/auth/gmail.compose",
      "https://www.googleapis.com/auth/userinfo.email",
    ].join(" "),
    access_type: "offline",
    prompt:      "consent", // always get a fresh refresh token on first connect
    state,
  });

  const res = NextResponse.redirect(
    `https://accounts.google.com/o/oauth2/v2/auth?${params}`
  );

  // Store state in a short-lived httpOnly cookie — verified in the callback
  res.cookies.set("oauth_state", state, {
    httpOnly: true,
    secure:   process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge:   600, // 10 minutes — plenty of time to complete OAuth
    path:     "/",
  });

  return res;
}
