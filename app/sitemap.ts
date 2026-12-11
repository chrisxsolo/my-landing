import { getJournalServicesByPostId } from "@/lib/blog/journalServices";
import { SITE_URL } from "@/lib/seo/siteMetadata";
import type { MetadataRoute } from "next";
import { getBlogPostSummaries, type BlogPostSummary } from "@/lib/professionalData";
import { belongsToArchive } from "@/lib/blog/categoryPosts";
import { getPublishedFamilyLocations } from "@/lib/familyGuide/locations";
import { getPublishedCouplesLocations } from "@/lib/couplesGuide/locations";
import { getPublishedPortraitLocations } from "@/lib/portraitGuide/locations";
import { indexableDbGuidePaths } from "@/lib/locations/guideListings";
import { BLOG_CATEGORIES } from "@/lib/blogCategories";
import { getSchoolSpotsGuidePhotos } from "@/lib/pagePhotos/publicPages";
import { BUILT_IN_SCHOOLS } from "@/lib/contentEngine/schools";
import { SCHOOL_SLUGS, type SchoolSlug } from "@/lib/contentEngine/taxonomy";

// ─────────────────────────────────────────────────────────────────────────────
// app/sitemap.ts — programmatic sitemap served at /sitemap.xml
//
// Lists every public, indexable route plus dynamic journal/blog entries pulled
// from Supabase. Private routes (admin, dashboard, login, auth, api) are omitted
// here AND disallowed in robots.ts.
//
// Revalidates hourly so newly published journal entries appear without a redeploy.
// ─────────────────────────────────────────────────────────────────────────────

export const revalidate = 3600;

// Static public routes with their relative SEO weight.
// Google ignores priority and changeFrequency. Retain the site’s existing hints for other engines.
const STATIC_ROUTES: Array<{
  path: string;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
  priority: number;
}> = [
  { path: "/", changeFrequency: "weekly", priority: 1.0 },
  { path: "/grads/uc-berkeley", changeFrequency: "monthly", priority: 0.9 },
  { path: "/grads/sjsu", changeFrequency: "monthly", priority: 0.9 },
  { path: "/grads/usf", changeFrequency: "monthly", priority: 0.9 },
  { path: "/grads/sf-state", changeFrequency: "monthly", priority: 0.9 },
  { path: "/grads/csueb", changeFrequency: "monthly", priority: 0.9 },
  { path: "/grads/santa-clara", changeFrequency: "monthly", priority: 0.9 },
  { path: "/grads/stanford", changeFrequency: "monthly", priority: 0.9 },
  { path: "/pricing", changeFrequency: "monthly", priority: 0.8 },
  { path: "/pricing/grads", changeFrequency: "monthly", priority: 0.8 },
  { path: "/pricing/couples", changeFrequency: "monthly", priority: 0.7 },
  { path: "/pricing/families", changeFrequency: "monthly", priority: 0.7 },
  { path: "/pricing/elopements", changeFrequency: "monthly", priority: 0.7 },
  { path: "/pricing/maternity", changeFrequency: "monthly", priority: 0.7 },
  { path: "/pricing/events", changeFrequency: "monthly", priority: 0.7 },
  { path: "/grad-guide", changeFrequency: "monthly", priority: 0.8 },
  { path: "/grad-guide/what-to-wear", changeFrequency: "monthly", priority: 0.7 },
  { path: "/grad-guide/how-to-prepare", changeFrequency: "monthly", priority: 0.7 },
  { path: "/grad-guide/posing", changeFrequency: "monthly", priority: 0.7 },
  { path: "/grad-guide/campus-spots", changeFrequency: "monthly", priority: 0.7 },
  { path: "/family-guide", changeFrequency: "monthly", priority: 0.8 },
  { path: "/family-guide/locations", changeFrequency: "monthly", priority: 0.7 },
  { path: "/family-guide/what-to-wear", changeFrequency: "monthly", priority: 0.6 },
  { path: "/family-guide/how-to-prepare", changeFrequency: "monthly", priority: 0.6 },
  { path: "/family-guide/what-to-expect", changeFrequency: "monthly", priority: 0.6 },
  { path: "/family-guide/best-time-for-family-photos", changeFrequency: "monthly", priority: 0.6 },
  { path: "/family-guide/faq", changeFrequency: "monthly", priority: 0.6 },
  { path: "/couples-guide", changeFrequency: "monthly", priority: 0.8 },
  { path: "/couples-guide/locations", changeFrequency: "monthly", priority: 0.7 },
  { path: "/couples-guide/what-to-wear", changeFrequency: "monthly", priority: 0.6 },
  { path: "/couples-guide/how-to-prepare", changeFrequency: "monthly", priority: 0.6 },
  { path: "/couples-guide/what-to-expect", changeFrequency: "monthly", priority: 0.6 },
  { path: "/couples-guide/best-time-for-couples-photos", changeFrequency: "monthly", priority: 0.6 },
  { path: "/couples-guide/faq", changeFrequency: "monthly", priority: 0.6 },
  { path: "/portrait-guide", changeFrequency: "monthly", priority: 0.8 },
  { path: "/portrait-guide/locations", changeFrequency: "monthly", priority: 0.7 },
  { path: "/portrait-guide/what-to-wear", changeFrequency: "monthly", priority: 0.6 },
  { path: "/portrait-guide/how-to-prepare", changeFrequency: "monthly", priority: 0.6 },
  { path: "/portrait-guide/what-to-expect", changeFrequency: "monthly", priority: 0.6 },
  { path: "/portrait-guide/best-time-for-portraits", changeFrequency: "monthly", priority: 0.6 },
  { path: "/portrait-guide/faq", changeFrequency: "monthly", priority: 0.6 },
  { path: "/bay-area-locations", changeFrequency: "monthly", priority: 0.7 },
  { path: "/faq", changeFrequency: "monthly", priority: 0.6 },
  { path: "/faq/graduation", changeFrequency: "monthly", priority: 0.7 },
  { path: "/portfolio", changeFrequency: "weekly", priority: 0.7 },
  { path: "/portfolio/grads", changeFrequency: "weekly", priority: 0.8 },
  { path: "/portfolio/families", changeFrequency: "weekly", priority: 0.7 },
  { path: "/portfolio/couples", changeFrequency: "weekly", priority: 0.8 },
  { path: "/blog", changeFrequency: "weekly", priority: 0.7 },
  { path: "/about", changeFrequency: "monthly", priority: 0.6 },
  { path: "/availability", changeFrequency: "weekly", priority: 0.6 },
  { path: "/contact", changeFrequency: "yearly", priority: 0.6 },
  { path: "/privacy", changeFrequency: "yearly", priority: 0.2 },
  { path: "/terms", changeFrequency: "yearly", priority: 0.2 },
];

// /grads/<slug>/spots: a campus whose spot sections show photos is a richer
// page than one that is text only, so the two get different weights.
const SPOTS_PRIORITY = { withPhotos: 0.8, textOnly: 0.5 } as const;

async function spotsGuideHasPhotos(slug: SchoolSlug): Promise<boolean> {
  try {
    const photos = await getSchoolSpotsGuidePhotos(slug, BUILT_IN_SCHOOLS[slug].shortName);
    return Object.values(photos.bySpot).some((section) => section.length > 0);
  } catch (err) {
    console.error(`[sitemap] could not read spot photos for ${slug}; keeping the higher priority`, err);
    return true;
  }
}

async function spotsGuideEntries(): Promise<MetadataRoute.Sitemap> {
  return Promise.all(SCHOOL_SLUGS.map(async (slug) => ({
    url: `${SITE_URL}/grads/${slug}/spots`,
    changeFrequency: "monthly" as const,
    priority: (await spotsGuideHasPhotos(slug)) ? SPOTS_PRIORITY.withPhotos : SPOTS_PRIORITY.textOnly,
  })));
}

// Next emits image URLs verbatim. Limit entries to permanent, public assets
// from this site and its storage bucket. Never expose signed gallery URLs.
function sitemapImages(post: BlogPostSummary): string[] {
  const urls = [post.cover_image_url, ...(post.extra_image_urls ?? [])];
  const images = new Set<string>();
  for (const raw of urls) {
    if (!raw || !URL.canParse(raw, SITE_URL)) continue;
    const url = new URL(raw, SITE_URL);
    if (url.search || url.hash || url.username || url.password || url.href.includes("&")) continue;
    const local = url.origin === SITE_URL && url.pathname.startsWith("/images/");
    const storage = url.origin === process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "")
      && url.pathname.startsWith("/storage/v1/object/public/grad-photos/");
    if (local || storage) images.add(url.href);
  }
  return [...images].slice(0, 1000);
}

function blogEntry(post: BlogPostSummary): MetadataRoute.Sitemap[number] {
  const timestamp = Math.max(Date.parse(post.published_at) || 0, Date.parse(post.content_modified_at ?? "") || 0);
  return {
    url: `${SITE_URL}/blog/${encodeURIComponent(post.slug)}`,
    lastModified: timestamp ? new Date(timestamp) : undefined,
    images: sitemapImages(post),
    changeFrequency: "yearly", priority: 0.6,
  };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Static routes intentionally omit lastModified: we have no real
  // per-page modification timestamps, and stamping "now" on every hourly
  // regeneration would broadcast a false "recently changed" signal.
  const staticEntries: MetadataRoute.Sitemap = STATIC_ROUTES.map((route) => ({
    url: `${SITE_URL}${route.path}`,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
  const [spotsEntries, posts, guidePaths, services] = await Promise.all([
    spotsGuideEntries(), getBlogPostSummaries("professional"), indexableDbGuidePaths(), getJournalServicesByPostId(),
  ]);
  const blogEntries = posts.map(blogEntry);

  // Individual family-location pages — generated from the published location
  // registry, so new locations appear in the sitemap automatically.
  const familyLocationEntries: MetadataRoute.Sitemap = getPublishedFamilyLocations().map((loc) => ({
    url: `${SITE_URL}${loc.canonicalPath}`,
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  // Individual couples-location pages — generated from the published location
  // registry, so new locations appear in the sitemap automatically once published.
  const couplesLocationEntries: MetadataRoute.Sitemap = getPublishedCouplesLocations().map((loc) => ({
    url: `${SITE_URL}${loc.canonicalPath}`,
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  // Individual portrait-location pages — generated from the published location
  // registry, so new locations appear in the sitemap automatically once published.
  const portraitLocationEntries: MetadataRoute.Sitemap = getPublishedPortraitLocations().map((loc) => ({
    url: `${SITE_URL}${loc.canonicalPath}`,
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  // Database location guides (approved Content Engine proposals) — only the
  // ones marked indexable (a credible set of photos), like the static pages.
  const dbGuideEntries: MetadataRoute.Sitemap = guidePaths.map((path) => ({
    url: `${SITE_URL}${path}`,
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  // Blog category archives (e.g. the family journal) — included only once a
  // category has at least one post, so empty/thin archives stay out of the index.
  const categoryEntries: MetadataRoute.Sitemap = Object.values(BLOG_CATEGORIES)
    .filter(category => posts.some(post => belongsToArchive(post, category, services)))
    .map((c) => ({
      url: `${SITE_URL}/blog/category/${c.slug}`,
      changeFrequency: "weekly",
      priority: 0.6,
    }));

  const entries = [
    ...staticEntries, ...spotsEntries, ...familyLocationEntries, ...couplesLocationEntries,
    ...portraitLocationEntries, ...dbGuideEntries, ...categoryEntries, ...blogEntries,
  ];
  return [...new Map(entries.map(entry => [entry.url, entry])).values()];
}
