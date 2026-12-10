// Server-only: what the public invoice page and its two routes share. A
// client holds a link, not an account, so every request here is checked
// against the link's signature and slowed down per address.

import { isValidAdminSession } from "../adminAuthShared";
import { rateLimit } from "../rateLimit";

const ADMIN_COOKIE = "admin_session";
const REQUESTS_PER_MINUTE = 40;
const WINDOW_MS = 60_000;

interface HeaderReader { get(name: string): string | null }
interface CookieReader { get(name: string): { value: string } | undefined }

export function clientAddress(headers: HeaderReader): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/** False once one address has asked for invoice links too often; the caller answers as if the link did not exist. */
export function allowInvoiceLinkRequest(headers: HeaderReader): boolean {
  return rateLimit(`invoice-link:${clientAddress(headers)}`, REQUESTS_PER_MINUTE, WINDOW_MS).ok;
}

/** The signed-in photographer, who may preview drafts and whose visits are not counted as the client's. */
export function isPhotographer(cookies: CookieReader): boolean {
  return isValidAdminSession(cookies.get(ADMIN_COOKIE)?.value, process.env.ADMIN_SESSION_SECRET);
}

/** Never cached, never indexed, and never named in a Referer header. */
export const PRIVATE_DOCUMENT_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Referrer-Policy": "no-referrer",
} as const;
