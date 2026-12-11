// BLOG CATEGORY ARCHIVE  →  /blog/category/[category]
// Crawlable category page that lives inside the existing /blog system (does not
// touch /blog or /blog/[slug]). Only curated categories in BLOG_CATEGORIES get a
// page (generateStaticParams + dynamicParams=false), so no arbitrary thin URLs.
// While a category has no posts yet it renders a tasteful empty state and is
// noindex (excluded from the sitemap too); it becomes indexable once posts exist.

import type { Metadata } from "next";
import { cache } from "react";
import { absoluteUrl, buildPageMetadata } from "@/lib/seo/siteMetadata";
import Link from "next/link";
import JsonLd from "@/app/components/JsonLd";
import { webPageEntity } from "@/lib/seo/schema";
import { notFound } from "next/navigation";
import { PostCard } from "../../BlogPostCards";
import { toIndexPost } from "../../toIndexPost";
import { buildBreadcrumbJsonLd } from "@/lib/breadcrumbs";
import { getJournalPostsForCategory } from "@/lib/blog/categoryPosts";
import { getBlogCategory, getBlogCategorySlugs } from "@/lib/blogCategories";
import { BLOG_INDEX_CSS } from "../../blogIndexStyles";

const loadArchive = cache(getJournalPostsForCategory);

export const revalidate = 3600;
export const dynamicParams = false;

export function generateStaticParams() {
  return getBlogCategorySlugs().map((category) => ({ category }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category } = await params;
  const cat = getBlogCategory(category);
  if (!cat) return {};
  const path = `/blog/category/${cat.slug}`;
  const posts = await loadArchive(cat.slug);
  return buildPageMetadata({
    title: cat.title,
    description: cat.description,
    path,
    // Thin while empty: keep out of the index until there's at least one post.
    ...(posts.length === 0 ? { robots: { index: false, follow: true } } : {}),
  });
}

export default async function BlogCategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  const cat = getBlogCategory(category);
  if (!cat) notFound();

  const posts = await loadArchive(cat.slug);
  const path = `/blog/category/${cat.slug}`;
  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Journal", path: "/blog" },
    { name: cat.title, path },
  ]);

  const items = posts.map((post, i) => ({
    "@type": "ListItem", name: post.title, position: i + 1, url: absoluteUrl(`/blog/${post.slug}`),
  }));
  const archive = webPageEntity({
    type: "CollectionPage", name: cat.title, description: cat.description, path,
    mainEntity: items.length ? { "@type": "ItemList", itemListElement: items } : undefined,
  });

  return (
    <main className="blog-page">
      <style>{BLOG_INDEX_CSS}</style>
      <JsonLd data={archive} />
      <JsonLd data={breadcrumbLd} />

      <div className="blog-shell">
        <nav className="journal-crumbs" aria-label="Breadcrumb">
          <Link href="/">Home</Link><span aria-hidden="true">/</span>
          <Link href="/blog">Journal</Link><span aria-hidden="true">/</span>
          <span aria-current="page">{cat.title}</span>
        </nav>
        <header className="journal-heading journal-archive-heading">
          <h1>{cat.title}</h1>
          <p>{cat.intro}</p>
        </header>
        {posts.length > 0 ? (
          <div className="blog-grid journal-archive-grid">
            {posts.map((post, i) => <PostCard key={post.id} post={toIndexPost(post)} priority={i === 0} />)}
          </div>
        ) : (
          <p className="blog-empty">{cat.guide?.emptyState ?? "Journal posts are on the way."}</p>
        )}
        {cat.guide && <nav className="journal-related" aria-label="Related guides">
          <Link href={cat.guide.href}>{cat.guide.label} →</Link>
          <Link href={cat.guide.locationsHref}>{cat.guide.locationsLabel} →</Link>
        </nav>}
      </div>
    </main>
  );
}
