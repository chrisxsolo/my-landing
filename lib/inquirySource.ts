// lib/inquirySource.ts
// "How did you find me?" — the client's own answer on the inquiry form.
//
// This is what the client TELLS us. It is stored on its own columns and is
// never mixed with what the site measures (UTM / referrer on visitor_sessions,
// see lib/attribution): neither one overwrites or fills in the other.
//
// The keys are stored in inquiries.self_reported_source and are mirrored by a
// CHECK constraint (migration 20261204000002) — add a key in both places.

export const INQUIRY_SOURCE_OPTIONS = [
  { key: "instagram", label: "Instagram" },
  { key: "google", label: "Google Search or Maps" },
  { key: "tiktok", label: "TikTok" },
  { key: "reddit", label: "Reddit" },
  { key: "referral", label: "Friend or referral" },
  { key: "returning_client", label: "Returning client" },
  { key: "other", label: "Other" },
] as const;

export type InquirySourceKey = (typeof INQUIRY_SOURCE_OPTIONS)[number]["key"];

export const INQUIRY_SOURCE_OTHER: InquirySourceKey = "other";
export const INQUIRY_SOURCE_DETAIL_MAX = 120;

export type SelfReportedSource = {
  source: InquirySourceKey | null;
  detail: string | null;
};

function isSourceKey(value: string): value is InquirySourceKey {
  return INQUIRY_SOURCE_OPTIONS.some((option) => option.key === value);
}

/**
 * Reads the two optional form answers. Anything that is not one of the offered
 * options becomes "not answered" rather than an error: an optional question
 * must never stop an inquiry. The detail only counts alongside "Other".
 */
export function readSelfReportedSource(source: unknown, detail: unknown): SelfReportedSource {
  const key = typeof source === "string" ? source.trim() : "";
  if (!isSourceKey(key)) return { source: null, detail: null };
  if (key !== INQUIRY_SOURCE_OTHER || typeof detail !== "string") return { source: key, detail: null };
  const trimmed = detail.trim().slice(0, INQUIRY_SOURCE_DETAIL_MAX).trim();
  return { source: key, detail: trimmed || null };
}

/** Display text for the CRM and the notification email; null when unanswered. */
export function formatSelfReportedSource(
  source: string | null | undefined,
  detail?: string | null,
): string | null {
  const option = INQUIRY_SOURCE_OPTIONS.find((candidate) => candidate.key === source);
  if (!option) return null;
  return option.key === INQUIRY_SOURCE_OTHER && detail ? `${option.label}: ${detail}` : option.label;
}
