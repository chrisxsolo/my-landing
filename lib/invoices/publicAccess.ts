// Server-only: what the public invoice page and its two routes share. A
// client holds a link, not an account, so every request here is checked
// against the link's signature and slowed down per address.

import { isValidAdminSession } from "../adminAuthShared";
import { rateLimit } from "../rateLimit";

const ADMIN_COOKIE = "admin_session";
const REQUESTS_PER_MINUTE = 40;
const WINDOW_MS = 60_000;
const REPORTS_PER_WINDOW = 6;
const REPORT_WINDOW_MS = 10 * 60_000;
const JSON_TYPE = "application/json";

interface HeaderReader { get(name: string): string | null }
interface CookieReader { get(name: string): { value: string } | undefined }

export function clientAddress(headers: HeaderReader): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/** False once one address has asked for invoice links too often; the caller answers as if the link did not exist. */
export function allowInvoiceLinkRequest(headers: HeaderReader): boolean {
  return rateLimit(`invoice-link:${clientAddress(headers)}`, REQUESTS_PER_MINUTE, WINDOW_MS).ok;
}

/**
 * A tighter limit of its own for filing a payment report: a handful per
 * address every ten minutes. It only slows one address on one server; the
 * lasting limit is per invoice, in the database.
 */
export function allowPaymentReportRequest(headers: HeaderReader): boolean {
  return rateLimit(`invoice-report:${clientAddress(headers)}`, REPORTS_PER_WINDOW, REPORT_WINDOW_MS).ok;
}

function hostOf(origin: string): string | null {
  try {
    return new URL(origin).host.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * True only for a JSON request sent by this site's own page. A browser states
 * where a request came from in Sec-Fetch-Site, which page script cannot set;
 * where that header is missing, the Origin must be this site. Another site
 * therefore cannot use a leaked link to file something from a person's browser.
 */
export function isSameOriginJsonRequest(headers: HeaderReader, requestHost: string): boolean {
  if (!(headers.get("content-type") ?? "").toLowerCase().startsWith(JSON_TYPE)) return false;
  const fetchSite = headers.get("sec-fetch-site");
  if (fetchSite) return fetchSite === "same-origin";
  const origin = hostOf(headers.get("origin") ?? "");
  const hosts = [requestHost, headers.get("host"), headers.get("x-forwarded-host")].map((host) => host?.toLowerCase());
  return origin !== null && hosts.includes(origin);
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
