import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAdmin } from "@/lib/requireAdmin";
import { GALLERY_COOKIE, GALLERY_TABLES as T } from "./constants";
import { checked, galleryJson } from "./http";
import { GalleryError, canOpenGallery, verifySecret } from "./security";
import { activity, galleryBySlug } from "./store";
import type { Gallery } from "./types";

export const tokenHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export interface GalleryAccess {
  gallery: Gallery;
  admin: boolean;
  email: string;
  verified: boolean;
}
export async function rateLimit(
  db: SupabaseClient,
  req: NextRequest,
  gallery: Gallery,
  action: string,
  limit = 10,
) {
  // Trust platform IP only on Vercel. Else use a shared gallery bucket, not spoofable forwarding headers.
  const ip = process.env.VERCEL
    ? (req.headers.get("x-vercel-forwarded-for") ?? "unknown")
    : "local";
  const key = tokenHash(`${gallery.id}:${action}:${ip}`);
  const allowed = checked(
    await db.rpc("gallery_rate_limit", {
      p_key: key,
      p_limit: limit,
      p_seconds: 900,
    }),
  );
  if (!allowed)
    throw new GalleryError(
      "Too many attempts. Please try again in 15 minutes.",
      429,
    );
  return key;
}
export async function clearAttempts(db: SupabaseClient, key: string) {
  checked(await db.from(T.limits).delete().eq("key", key));
}
export async function authorizeGallery(
  db: SupabaseClient,
  req: NextRequest,
  slug: string,
): Promise<GalleryAccess> {
  const gallery = await galleryBySlug(db, slug);
  if (
    req.nextUrl.searchParams.get("preview") === "1" &&
    !requireAdmin(req) &&
    gallery.status !== "deleted"
  )
    return { gallery, admin: true, email: "", verified: false };
  if (!canOpenGallery(gallery))
    throw new GalleryError("Gallery unavailable.", 404);
  const raw = req.cookies.get(GALLERY_COOKIE + gallery.id)?.value;
  if (raw && raw.length <= 128) {
    const session = checked(
      await db
        .from(T.access)
        .select("email,verified_client")
        .eq("token_hash", tokenHash(raw))
        .eq("gallery_id", gallery.id)
        .eq("kind", "session")
        .eq("access_version", gallery.access_version)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle(),
    );
    if (session)
      return {
        gallery,
        admin: false,
        email: session.email,
        verified: session.verified_client,
      };
  }
  if (["public", "unlisted"].includes(gallery.privacy))
    return { gallery, admin: false, email: "", verified: false };
  throw new GalleryError(
    "This gallery requires a password or a private client link.",
    401,
  );
}
async function sessionCookie(
  db: SupabaseClient,
  gallery: Gallery,
  email: string,
  verified: boolean,
): Promise<NextResponse> {
  const token = randomBytes(32).toString("base64url");
  checked(
    await db.from(T.access).insert({
      token_hash: tokenHash(token),
      gallery_id: gallery.id,
      access_version: gallery.access_version,
      kind: "session",
      email,
      verified_client: verified,
      expires_at: new Date(Date.now() + 24 * 3600_000).toISOString(),
    }),
  );
  const response = galleryJson({ ok: true });
  response.cookies.set(GALLERY_COOKIE + gallery.id, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 86400,
  });
  return response;
}
export async function openGallery(
  db: SupabaseClient,
  req: NextRequest,
  slug: string,
  input: { password?: string; token?: string },
) {
  const gallery = await galleryBySlug(db, slug);
  if (!canOpenGallery(gallery))
    throw new GalleryError("Gallery unavailable.", 404);
  const attemptKey = await rateLimit(db, req, gallery, "access");
  if (gallery.privacy === "password") {
    if (!input.password && input.token)
      throw new GalleryError(
        "Enter the collection password from your email.",
        401,
      );
    if (!(await verifySecret(input.password ?? "", gallery.password_hash)))
      throw new GalleryError("The collection password is not valid.", 403);
    await clearAttempts(db, attemptKey);
    return sessionCookie(db, gallery, "", false);
  }
  if (input.token) {
    const invite = checked(
      await db
        .from(T.access)
        .select("email,verified_client")
        .eq("token_hash", tokenHash(input.token))
        .eq("gallery_id", gallery.id)
        .eq("kind", "invite")
        .eq("access_version", gallery.access_version)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle(),
    );
    if (!invite)
      throw new GalleryError(
        "This access link has expired or is invalid.",
        403,
      );
    await clearAttempts(db, attemptKey);
    await activity(db, gallery.id, "client_access", {
      verified_client: invite.verified_client,
    });
    return sessionCookie(db, gallery, invite.email, invite.verified_client);
  }
  throw new GalleryError("The password or private link is not valid.", 403);
}
export async function createInvite(db: SupabaseClient, gallery: Gallery) {
  if (!canOpenGallery(gallery))
    throw new GalleryError(
      "Publish the gallery before creating a client access link.",
      409,
    );
  if (gallery.privacy === "password")
    return { path: `/gallery/${gallery.slug}`, expires_in_days: 14 };
  const token = randomBytes(32).toString("base64url");
  checked(
    await db.from(T.access).insert({
      token_hash: tokenHash(token),
      gallery_id: gallery.id,
      access_version: gallery.access_version,
      kind: "invite",
      email: gallery.client_email,
      verified_client: false,
      expires_at: new Date(Date.now() + 14 * 86400_000).toISOString(),
    }),
  );
  await activity(db, gallery.id, "access_link_created");
  // A possession link identifies the intended recipient but is never called email-verified.
  return {
    path: `/gallery/${gallery.slug}#access=${token}`,
    expires_in_days: 14,
  };
}
