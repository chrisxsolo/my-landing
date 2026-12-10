// INDIVIDUAL FAMILY LOCATION PAGE  →  /family-guide/locations/[slug]
// Statically generated from the published location registry (one URL per config).
// Unknown slugs 404 (database guides render on demand), and so does an unpublished
// location that has no family photos yet: it is taken off the site until a photo
// is tagged to it. Photos are fetched on the server (ISR) and passed into the
// shared template, so each page has its own metadata, canonical, and JSON-LD.

import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import { notFound } from "next/navigation";
import FamilyLocationTemplate from "./FamilyLocationTemplate";
import { getAllFamilyLocations } from "@/lib/familyGuide/locations";
import { findFamilyLocation } from "@/lib/locations/guideListings";
import { getFamilyLocationPhotos } from "@/lib/familyGuide/photos";
import { familyJournalHasPosts } from "@/lib/familyGuide/journalPosts";

export const revalidate = 3600;
// Hand-written locations are prebuilt; database guides (approved Content
// Engine proposals) render on first request and then follow ISR. Unknown slugs 404.
export const dynamicParams = true;

export function generateStaticParams() {
  // Every registered location is prebuilt. Unpublished ones carry a noindex
  // robots tag (set in generateMetadata), are omitted from the sitemap, and 404
  // while they have no photos.
  return getAllFamilyLocations().map((loc) => ({ slug: loc.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await findFamilyLocation(slug);
  if (!data) return {};

  return buildPageMetadata({
    title: data.metaTitle,
    description: data.metaDescription,
    path: data.canonicalPath,
    keywords: data.keywords,
    type: "article",
    // Until a location has a credible set of photos, keep it out of search:
    // noindex (but follow internal links). Flip `published: true` to make it
    // indexable; it also enters the sitemap at that point.
    ...(data.published ? {} : { robots: { index: false, follow: true } }),
  });
}

export default async function FamilyLocationPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = await findFamilyLocation(slug);
  if (!data) notFound();

  const [photos, journalHasPosts] = await Promise.all([getFamilyLocationPhotos(data.slug), familyJournalHasPosts()]);
  // A published page always renders, so a failed photo read can never 404 it.
  if (!data.published && photos.length === 0) notFound();
  return <FamilyLocationTemplate data={data} photos={photos} journalHasPosts={journalHasPosts} />;
}
