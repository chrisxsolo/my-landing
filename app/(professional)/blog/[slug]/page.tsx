import styles from "./story.module.css";
import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getBlogPostBySlug } from "@/lib/professionalData";
import { buildBreadcrumbJsonLd } from "@/lib/breadcrumbs";
import { renderPostBody } from "./postBody";
import { toPlainText } from "@/lib/blog/markdown";
import { detectSchoolLink } from "@/lib/portfolioCategoryContent";
import {
  exploreLinksFor, isProposalStory, PROPOSAL_STORY_LINK, resolvePostService, type ServiceSignals,
} from "@/lib/blog/postService";
import { couplesPackageInquiryHref } from "@/lib/couplesInquiry";
import { getJournalServicesByPostId } from "@/lib/blog/journalServices";
import { getJournalLocationLinksByPostId } from "@/lib/blog/journalLocations";
import { normalizeCategoryTag } from "@/lib/blog/postCategories";
import { buildBookingIntentParams } from "@/lib/bookingIntent";
import { inquirySessionTypeFor } from "@/lib/serviceRegistry";
import type { ServiceType } from "@/lib/contentEngine/taxonomy";
import ContentEventBeacon from "@/app/components/ContentEventBeacon";
import LcpPhoto from "@/app/components/LcpPhoto";
import { WEBSITE_ID, businessRef, personRef } from "@/lib/seo/schema";
import { absoluteUrl } from "@/lib/seo/siteMetadata";

// Cached/ISR: rebuilt at most hourly, or immediately on admin post saves
// (POST /api/admin/revalidate).
export const revalidate = 3600;

type Props = { params: Promise<{ slug: string }> };

// Preselects the post's service on the inquiry form. A proposal story hands
// off to the proposal inquiry rather than a general couples one.
function inquiryHrefFor(service: ServiceType | null, proposalStory: boolean): string {
  if (proposalStory) return couplesPackageInquiryHref("proposal", "journal");
  const sessionType = inquirySessionTypeFor(service);
  if (!sessionType) return "/contact";
  return `/contact?${buildBookingIntentParams({ sourcePage: "journal", sessionType }).toString()}`;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "long", day: "numeric", year: "numeric",
  });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await getBlogPostBySlug("professional", slug);
  if (!post) return { title: "Not Found" };
  const plain = toPlainText(post.body);
  const description = post.meta_description || (plain.length > 155 ? `${plain.slice(0, 155).trim()}…` : plain);
  const image = post.og_image_url || post.cover_image_url;
  return buildPageMetadata({
    title: post.title,
    description,
    path: `/blog/${post.slug}`,
    type: "article",
    publishedTime: post.published_at,
    ...(post.meta_keywords ? { keywords: post.meta_keywords } : {}),
    // The post's own cover; the brand image only when a post has none.
    ...(image ? { image: { url: image, alt: post.cover_image_alt || post.title } } : {}),
  });
}

export default async function ProfessionalBlogPostPage({ params }: Props) {
  const { slug } = await params;
  const [post, servicesByPostId, locationLinksByPostId] = await Promise.all([
    getBlogPostBySlug("professional", slug),
    getJournalServicesByPostId(),
    getJournalLocationLinksByPostId(),
  ]);
  if (!post) notFound();

  const extraImages = post.extra_image_urls ?? [];
  const schoolLink = detectSchoolLink(`${post.title} ${post.slug}`);
  const signals: ServiceSignals = {
    categoryTags: [...(post.sites ?? []), post.category],
    engineService: servicesByPostId[String(post.id)] ?? null,
    tagToCategory: (tag) => normalizeCategoryTag(tag)?.slug ?? null,
    text: `${post.title} ${post.slug}`,
  };
  const service = resolvePostService(signals) ?? (schoolLink ? "grads" : null); // a school name alone still means a grad post
  const proposalStory = service === "couples" && isProposalStory(signals);
  // Campus links only on graduation posts: a couples shoot on a campus
  // shouldn't send readers to that school's grad page. The location guide
  // appears only when the session's place is published in the location library.
  const serviceLinks = exploreLinksFor(
    service, service === "grads" ? schoolLink : null, locationLinksByPostId[String(post.id)] ?? null,
  );
  const exploreLinks = proposalStory ? [PROPOSAL_STORY_LINK, ...serviceLinks] : serviceLinks;
  const inquiryHref = inquiryHrefFor(service, proposalStory);

  const postUrl = absoluteUrl(`/blog/${post.slug}`);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "@id": postUrl,
    url: postUrl,
    mainEntityOfPage: postUrl,
    headline: post.title,
    description: post.meta_description || undefined,
    datePublished: post.published_at,
    image: [post.cover_image_url, ...extraImages].filter(Boolean),
    author: personRef(),
    publisher: businessRef(),
    isPartOf: { "@id": WEBSITE_ID },
  };

  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Blog", path: "/blog" },
    { name: post.title, path: `/blog/${post.slug}` },
  ]);

  return (
    <main className={styles.story}>
      <ContentEventBeacon contentType="blog_post" contentId={post.slug} target={{ type: "blog_post", id: String(post.id) }} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd).replace(/</g, "\\u003c") }}
      />

      <header className={styles.heading}>
        <div className={styles.masthead}>
          <Link href="/blog">← Back to the journal</Link>
          <time dateTime={post.published_at}>{formatDate(post.published_at)}</time>
        </div>
        <h1>{post.title}</h1>
      </header>

      {/* ── COVER IMAGE ── */}
      {post.cover_image_url && (
        <div className="slug-cover">
          <div className="slug-cover-frame">
            {/* The cover is the page's largest paint: preloaded, high priority,
                and a lighter encode on phones (see LcpPhoto). */}
            <LcpPhoto
              src={post.cover_image_url}
              alt={post.cover_image_alt || post.title}
              sizes="(max-width: 1400px) 100vw, 1400px"
              quality={90}
            />
          </div>
        </div>
      )}

      {/* ── BODY ── */}
      <div className="slug-body-grid">
        <aside className={styles.byline}>
          <p>Photographs and words by <Link href="/about" rel="author">Chris Solorzano</Link>, Bay Area photographer.</p>
        </aside>
        <article className={styles.article}>{renderPostBody(post.body)}</article>
      </div>

      {/* ── EXTRA IMAGES ── below the article, so each photo loads as the
          reader scrolls near it (next/image's default) rather than all at once. */}
      {extraImages.length > 0 && (
        <section className={styles.gallery}>
          <h2>More from this story</h2>
          <div className={styles.galleryGrid}>
            {extraImages.map((url, i) => (
              <div key={url} className="slug-extra" style={{
                marginBottom: 8,
                breakInside: "avoid",
                aspectRatio: i % 2 === 0 ? "4/5" : "5/4",
                position: "relative",
              }}>
                <Image
                  src={url}
                  alt={post.extra_image_alts?.[i] || `${post.title} — image ${i + 1}`}
                  className="slug-extra-img"
                  fill
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  style={{ objectFit: "cover" }}
                  quality={85}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── INTERNAL LINKS — site navigation for this kind of post (the
          article body carries its own contextual links) ── */}
      <section className={styles.explore}>
        <h2>Keep exploring</h2>
        <ul>
          {exploreLinks.map(link => (
            <li key={link.href}><Link href={link.href}>{link.label} →</Link></li>
          ))}
        </ul>
      </section>
      <section className={styles.inquiry}>
        <h2>Want to create something like this?</h2>
        <Link href={inquiryHref}>Book a Session <span aria-hidden="true">→</span></Link>
      </section>
    </main>
  );
}
