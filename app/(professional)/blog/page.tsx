// ─────────────────────────────────────────────────────────────────────────────
// PROFESSIONAL BLOG PAGE  →  soloxsnaps.com/blog
// ─────────────────────────────────────────────────────────────────────────────

import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import { getBlogPostSummaries } from "@/lib/professionalData";
import { getJournalServicesByPostId } from "@/lib/blog/journalServices";
import { buildCategoryFilters, resolvePostCategories } from "@/lib/blog/postCategories";
import BlogIndex from "./BlogIndex";
import { toIndexPost } from "./toIndexPost";
import { BLOG_INDEX_CSS } from "./blogIndexStyles";
import { BLOG_FILTER_CSS } from "./blogFilterStyles";
import JsonLd from "@/app/components/JsonLd";
import { webPageEntity } from "@/lib/seo/schema";

// Cached/ISR: rebuilt at most hourly, or immediately when the admin saves a
// post (POST /api/admin/revalidate). Category/sort filters run client-side and
// live in the query string, so every filtered view shares this one cached page
// and its canonical.
export const revalidate = 3600;

export const metadata: Metadata = buildPageMetadata({
  title: "Photography Journal: Bay Area Session Stories",
  description: "Session notes and case studies from SoloXSnaps: graduation, couples, and family photography across San Francisco and the Bay Area.",
  path: "/blog",
});

export default async function ProfessionalBlogPage() {
  const [summaries, engineServices] = await Promise.all([
    getBlogPostSummaries("professional"),
    getJournalServicesByPostId(),
  ]);
  const postCategories = summaries.map((post) =>
    resolvePostCategories(post, engineServices[String(post.id)] ?? null),
  );
  const posts = summaries.map((post, i) => toIndexPost(post, postCategories[i]));
  const filters = buildCategoryFilters(postCategories);

  return (
    <main className="blog-page">
      <style>{BLOG_INDEX_CSS + BLOG_FILTER_CSS}</style>
      <JsonLd data={webPageEntity({
        type: "Blog", name: "SoloXSnaps Journal", path: "/blog",
        description: String(metadata.description),
      })} />

      <header className="journal-heading blog-shell">
        <h1>Photography <em>journal</em></h1>
        <p>Session stories and photographs from San Francisco and across the Bay Area.</p>
      </header>

      {/* ── POSTS ────────────────────────────────────────────────────────── */}
      <section className="blog-list">
        <div className="blog-shell">
          <BlogIndex posts={posts} filters={filters} />
        </div>
      </section>
    </main>
  );
}
