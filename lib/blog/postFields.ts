import { BLOG_SLUG_PATTERN } from "@/lib/blog/postSlugs";
// The blog_posts columns an admin may write (pure, no I/O). The admin API and
// the revision restore both go through this list, so a request body or a
// stored snapshot can never set id, created_at or a column that does not exist.

export const EDITABLE_BLOG_POST_FIELDS = [
  "title", "body", "slug", "published_at", "category", "sites",
  "cover_image_url", "cover_image_alt", "extra_image_urls", "extra_image_alts", "og_image_url",
  "meta_description", "meta_keywords", "seo_title", "is_unpublished",
] as const;

export type EditableBlogPostField = (typeof EDITABLE_BLOG_POST_FIELDS)[number];

export type BlogPostUpdates = Partial<Record<EditableBlogPostField, unknown>>;

const FIELD_SET: ReadonlySet<string> = new Set(EDITABLE_BLOG_POST_FIELDS);

/** Only the editable columns of `input`, in list order; unknown keys are dropped. */
export function pickEditableFields(input: Record<string, unknown>): BlogPostUpdates {
  return Object.fromEntries(
    EDITABLE_BLOG_POST_FIELDS.filter((f) => f in input).map((f) => [f, input[f]]),
  ) as BlogPostUpdates;
}

/** Keys of `input` that are not editable columns (for a clear 400). */
export function rejectedFields(input: Record<string, unknown>): string[] {
  return Object.keys(input).filter((k) => !FIELD_SET.has(k));
}

export interface CoverState {
  cover_image_url: string | null;
  og_image_url: string | null;
}

/**
 * Keeps the social image on the cover when the cover changes: og_image_url
 * follows the new cover when it was empty or equal to the old cover, and is
 * left alone when it was set to something else on purpose or the update sets
 * it explicitly.
 */
export function withOgImageFollowingCover(current: CoverState, updates: BlogPostUpdates): BlogPostUpdates {
  if (!("cover_image_url" in updates) || "og_image_url" in updates) return updates;
  const nextCover = typeof updates.cover_image_url === "string" ? updates.cover_image_url : null;
  if (nextCover === current.cover_image_url) return updates;
  const ogFollowed = !current.og_image_url || current.og_image_url === current.cover_image_url;
  return ogFollowed ? { ...updates, og_image_url: nextCover } : updates;
}

/** Validate partial edits too. A missing key preserves the current value. */
export function invalidPostField(fields: BlogPostUpdates): string | null {
  if (!Object.keys(fields).length) return "Choose something to update.";
  for (const [field, value] of Object.entries(fields)) {
    if (field === "is_unpublished") {
      if (typeof value !== "boolean") return "Visibility must be a boolean.";
    } else if (field === "sites") {
      if (!Array.isArray(value) || !value.includes("professional") || !value.every(validTag)) return "Choose valid journal categories.";
    } else if (field === "extra_image_urls" || field === "extra_image_alts") {
      const valid = field === "extra_image_urls" ? publicPhoto : (alt: unknown) => typeof alt === "string" && alt.length <= 500;
      if (!Array.isArray(value) || !value.every(valid)) return "Invalid gallery images or descriptions.";
    } else if (field === "cover_image_url" || field === "og_image_url") {
      if (value !== null && !publicPhoto(value)) return "Choose a public HTTPS image.";
    } else if (field === "published_at") {
      if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) return "Choose a valid publication date.";
      if (Date.parse(value) > Date.now()) return "Use Schedule for future publication.";
    } else if (field === "slug") {
      if (typeof value !== "string" || value.length > 300 || !BLOG_SLUG_PATTERN.test(value)) return "Use lowercase words joined by hyphens for the URL.";
    } else if (field === "title" || field === "body" || field === "category") {
      if (typeof value !== "string" || !value.trim() || value.length > (field === "body" ? 60000 : 300)) return `Invalid ${field}.`;
    } else if (value !== null && (typeof value !== "string" || value.length > (field === "seo_title" ? 300 : 2000))) {
      return `Invalid ${field}.`;
    }
  }
  return null;
}

function validTag(value: unknown) {
  return typeof value === "string" && value.length <= 100 && value.trim() !== "";
}

function publicPhoto(value: unknown) {
  if (typeof value !== "string" || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:" && !url.password && !url.username &&
    !url.searchParams.has("token") && !url.pathname.includes("/object/sign/");
}
