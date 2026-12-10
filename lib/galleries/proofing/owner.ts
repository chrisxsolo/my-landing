import { randomBytes } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { tokenHash } from "../access";
export const ownerCookieName = (galleryId: string) =>
  `sx_gallery_owner_${galleryId}`;
export function readOwner(req: NextRequest, galleryId: string) {
  const token = req.cookies.get(ownerCookieName(galleryId))?.value;
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}
export const newOwner = () => randomBytes(32).toString("base64url");
export const ownerHash = tokenHash;
export function setOwnerCookie(
  response: NextResponse,
  galleryId: string,
  token: string,
) {
  response.cookies.set(ownerCookieName(galleryId), token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 365 * 86400,
    path: "/",
  });
}
