// Pure: session details read out of a client's email thread for the portal:
// the meeting point, and the gallery link the photographer sent. Everything
// here treats its input as untrusted text.

const MEETING_POINT_MAX_CHARS = 140;
const MEETING_POINT_MIN_CHARS = 3;

/**
 * Tidies the model's meeting point. It is shown to the client, so anything
 * that is not a short single line of plain words is dropped, never repaired.
 */
export function cleanMeetingPoint(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length < MEETING_POINT_MIN_CHARS || text.length > MEETING_POINT_MAX_CHARS) return null;
  if (/https?:\/\/|www\.|[<>{}]|@/i.test(text)) return null;
  return text;
}

const PIXIESET_DOMAIN = ".pixieset.com";
/** Pixieset hosts that serve its own app, invoices, contracts and marketing, never a client's gallery. */
const PIXIESET_NON_GALLERY_HOSTS = new Set([
  "www.pixieset.com", "studio.pixieset.com", "accounts.pixieset.com", "help.pixieset.com",
  "news.pixieset.com", "blog.pixieset.com", "galleries.pixieset.com",
]);
const STUDIO_HOSTS = new Set(["www.soloxsnaps.com", "soloxsnaps.com"]);
const STUDIO_GALLERY_PATH = /^\/gallery\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/;
const URL_PATTERN = /https:\/\/[^\s"'<>()\\]+/g;
const MAX_GALLERY_URL_CHARS = 300;

function asGalleryUrl(candidate: string): string | null {
  let url: URL;
  try { url = new URL(candidate.replace(/[.,;:!?]+$/, "")); } catch { return null; }
  const host = url.hostname.toLowerCase();
  const pixiesetGallery = host.endsWith(PIXIESET_DOMAIN) && !PIXIESET_NON_GALLERY_HOSTS.has(host) && url.pathname.length > 1;
  const studioGallery = STUDIO_HOSTS.has(host) && STUDIO_GALLERY_PATH.test(url.pathname);
  if (!pixiesetGallery && !studioGallery) return null;
  // Query strings and fragments carry tracking or access tokens: keep the address only.
  const clean = `https://${host}${url.pathname}`;
  return clean.length <= MAX_GALLERY_URL_CHARS ? clean : null;
}

/**
 * Client-gallery addresses found in one message's text (plain or HTML), in
 * order, without repeats. Only a Pixieset collection or this site's own
 * /gallery pages count; every other link is ignored.
 */
export function extractGalleryLinks(text: string): string[] {
  const found = (text.match(URL_PATTERN) ?? [])
    .map((candidate) => asGalleryUrl(candidate.replace(/&amp;/g, "&")))
    .filter((url): url is string => url !== null);
  return [...new Set(found)];
}
