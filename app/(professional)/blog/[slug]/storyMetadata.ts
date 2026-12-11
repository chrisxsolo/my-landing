import type { Metadata } from "next";
import { journalSnippet } from "@/lib/blog/journalSnippet";
import { buildBreadcrumbJsonLd } from "@/lib/breadcrumbs";
import type { BlogPost } from "@/lib/professionalData";
import { ABOUT_PATH, OWNER_NAME, WEBSITE_ID, businessRef, personRef } from "@/lib/seo/schema";
import { absoluteUrl, buildPageMetadata } from "@/lib/seo/siteMetadata";
import type { StoryPhoto } from "./storyPhotos";

function shareImage(post: BlogPost) {
  const url = post.og_image_url?.trim() || post.cover_image_url;
  if (!url) return undefined;
  const idx = post.extra_image_urls?.indexOf(url) ?? -1;
  const alt = url === post.cover_image_url ? post.cover_image_alt : post.extra_image_alts?.[idx];
  return { url, alt: alt?.trim() || post.title };
}

export function storyMetadata(post: BlogPost): Metadata {
  const url = absoluteUrl(ABOUT_PATH);
  const base = buildPageMetadata({
    ...journalSnippet(post),
    path: `/blog/${post.slug}`,
    type: "article",
    publishedTime: post.published_at,
    image: shareImage(post),
    robots: { index: true, follow: true, "max-image-preview": "large" },
  });
  return {
    ...base,
    authors: [{ name: OWNER_NAME, url }],
    openGraph: {
      ...base.openGraph, type: "article", authors: [url],
      modifiedTime: post.content_modified_at ?? undefined,
    },
  };
}

export function storySchema(post: BlogPost, photos: StoryPhoto[]) {
  const path = `/blog/${post.slug}`;
  const url = absoluteUrl(path);
  const image = photos.map(photo => ({
    "@type": "ImageObject", contentUrl: absoluteUrl(photo.url), url: absoluteUrl(photo.url),
    description: photo.description, creator: personRef(),
  }));
  const posting = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "@id": url,
    url,
    mainEntityOfPage: url,
    headline: post.title,
    description: journalSnippet(post).description,
    datePublished: post.published_at,
    dateModified: post.content_modified_at ?? undefined,
    image: image.length ? image : undefined,
    author: personRef(),
    publisher: businessRef(),
    isPartOf: { "@id": WEBSITE_ID },
  };
  const breadcrumbs = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Journal", path: "/blog" },
    { name: post.title, path },
  ]);
  return { posting, breadcrumbs };
}
