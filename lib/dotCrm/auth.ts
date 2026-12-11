import { createHash, timingSafeEqual } from "node:crypto";
import { LIVE_ORIGIN } from "@/lib/invoices/origin";

/** This credential is accepted only by the draft-only CRM endpoint, never by admin routes. */
export function validCrmCredential(headers: Headers, expectedHash = process.env.DOT_CRM_TOKEN_SHA256): boolean {
  if (!expectedHash || !/^[a-f0-9]{64}$/.test(expectedHash)) return false;
  const origin = headers.get("origin");
  if (origin && origin !== LIVE_ORIGIN) return false;
  const match = /^Bearer ([a-f0-9]{64})$/.exec(headers.get("authorization") ?? "");
  if (!match) return false;
  return timingSafeEqual(createHash("sha256").update(match[1]).digest(), Buffer.from(expectedHash, "hex"));
}
