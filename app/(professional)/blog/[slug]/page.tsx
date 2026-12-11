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

const CSS = `
  .slug-extra { overflow: hidden; }
  .slug-extra-img { transition: transform 0.7s ease; display: block; }
  .slug-extra:hover .slug-extra-img { transform: scale(1.03); }
  @media (max-width: 720px) {
    .slug-body-grid { grid-template-columns: 1fr !important; }
    .slug-aside { display: none !important; }
    .slug-extra-grid { columns: 1 !important; }
  }
  @media (min-width: 640px) { .slug-extra-grid { columns: 2; } }
  @media (min-width: 1024px) { .slug-extra-grid { columns: 3; } }
`;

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
    <main style={{ background: "#fff", color: "#1a1a1a", paddingTop: 80 }}>
      <ContentEventBeacon contentType="blog_post" contentId={post.slug} target={{ type: "blog_post", id: String(post.id) }} />
      <style>{CSS}</style>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd).replace(/</g, "\\u003c") }}
      />

      {/* ── HEADER ── */}
      <header style={{ padding: "60px 60px 48px", textAlign: "center", maxWidth: 900, margin: "0 auto" }}>
        <Link href="/blog" style={{
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: "0.7rem",
          letterSpacing: "0.2em",
          textTransform: "uppercase",
          color: "#555",
          textDecoration: "none",
          borderBottom: "1px solid rgba(0,0,0,0.12)",
          paddingBottom: 1,
        }}>
          ← Back to the journal
        </Link>
        <p style={{
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: "0.68rem",
          letterSpacing: "0.22em",
          textTransform: "uppercase",
          color: "#555",
          margin: "32px 0 16px",
        }}>
          {formatDate(post.published_at)}
        </p>
        <h1 style={{
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: "clamp(1.8rem, 5vw, 4.5rem)",
          fontWeight: 300,
          letterSpacing: "0.05em",
          color: "#111",
          lineHeight: 1.12,
          margin: "0 auto 32px",
        }}>
          {post.title}
        </h1>
        <div style={{ width: 36, height: 1, background: "rgba(0,0,0,0.12)", margin: "0 auto" }} />
      </header>

      {/* ── COVER IMAGE ── */}
      {post.cover_image_url && (
        <div className="slug-cover" style={{ padding: "0 20px 80px", maxWidth: 1400, margin: "0 auto" }}>
          <div className="slug-cover-frame" style={{ position: "relative", overflow: "hidden", maxHeight: 780, aspectRatio: "4/3" }}>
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
      <div className="slug-body-grid" style={{
        display: "grid",
        gridTemplateColumns: "220px 1fr",
        gap: "60px",
        maxWidth: 1100,
        margin: "0 auto",
        padding: "0 60px 100px",
      }}>
        <aside className="slug-aside">
          <p style={{
            fontFamily: "Georgia, 'Times New Roman', serif",
            fontSize: "0.68rem",
            letterSpacing: "0.22em",
            textTransform: "uppercase",
            color: "#555",
            marginBottom: 16,
          }}>
            Details
          </p>
          <p style={{
            fontFamily: "Georgia, 'Times New Roman', serif",
            fontStyle: "italic",
            fontSize: "0.88rem",
            lineHeight: 1.7,
            color: "#555",
          }}>
            Photographs and words by{" "}
            <Link href="/about" rel="author" style={{ color: "#4f6d67" }}>Chris Solorzano</Link>, Bay Area photographer.
          </p>
        </aside>
        <div>
          {renderPostBody(post.body)}
        </div>
      </div>

      {/* ── EXTRA IMAGES ── below the article, so each photo loads as the
          reader scrolls near it (next/image's default) rather than all at once. */}
      {extraImages.length > 0 && (
        <section style={{
          borderTop: "1px solid rgba(0,0,0,0.07)",
          padding: "80px 20px 100px",
        }}>
          <div style={{ maxWidth: 1400, margin: "0 auto" }}>
            <div style={{
              display: "flex",
              alignItems: "center",
              gap: 24,
              marginBottom: 48,
              padding: "0 40px",
            }}>
              <div style={{ flex: 1, height: 1, background: "rgba(0,0,0,0.07)" }} />
              <p style={{
                fontFamily: "Georgia, 'Times New Roman', serif",
                fontSize: "0.7rem",
                letterSpacing: "0.26em",
                textTransform: "uppercase",
                color: "#555",
                margin: 0,
                flexShrink: 0,
              }}>
                More from this story
              </p>
              <div style={{ flex: 1, height: 1, background: "rgba(0,0,0,0.07)" }} />
            </div>
            <div className="slug-extra-grid" style={{ columnGap: 8 }}>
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
          </div>
        </section>
      )}

      {/* ── INTERNAL LINKS — site navigation for this kind of post (the
          article body carries its own contextual links) ── */}
      <section style={{
        borderTop: "1px solid rgba(0,0,0,0.07)",
        padding: "64px 60px 0",
        maxWidth: 900,
        margin: "0 auto",
      }}>
        <p style={{
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: "0.7rem",
          letterSpacing: "0.22em",
          textTransform: "uppercase",
          color: "#555",
          marginBottom: 18,
        }}>
          Keep exploring
        </p>
        <ul style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "10px 14px",
          listStyle: "none",
          padding: 0,
          margin: 0,
          fontFamily: "Georgia, 'Times New Roman', serif",
        }}>
          {exploreLinks.map((l) => (
            <li key={l.href}>
              <Link href={l.href} style={{
                display: "inline-block",
                fontSize: "0.85rem",
                color: "#4f6d67",
                background: "rgba(246, 250, 248, 0.94)",
                border: "1px solid rgba(112, 139, 133, 0.22)",
                borderRadius: 999,
                padding: "8px 18px",
                textDecoration: "none",
              }}>
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {/* ── CTA ── */}
      <section style={{
        borderTop: "1px solid rgba(0,0,0,0.07)",
        padding: "80px 60px",
        textAlign: "center",
        marginTop: 64,
      }}>
        <p style={{
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontStyle: "italic",
          fontSize: "clamp(1rem, 2vw, 1.3rem)",
          color: "#555",
          marginBottom: 32,
        }}>
          Want to create something like this?
        </p>
        <Link href={inquiryHref} style={{
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: "0.75rem",
          letterSpacing: 0,
          color: "#4f6d67",
          background: "rgba(246, 250, 248, 0.94)",
          border: "1px solid rgba(112, 139, 133, 0.22)",
          borderRadius: 8,
          boxShadow: "0 10px 24px rgba(112, 139, 133, 0.05)",
          padding: "14px 36px",
          textDecoration: "none",
          display: "inline-block",
          fontWeight: 820,
        }}>
          Book a Session
        </Link>
      </section>
    </main>
  );
}
