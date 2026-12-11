import type { Metadata } from "next";
import { buildPageMetadata, type SocialImage } from "@/lib/seo/siteMetadata";
import Link from "next/link";
import { buildBreadcrumbJsonLd } from "@/lib/breadcrumbs";
import { PRICING_CATALOG } from "@/lib/pricingCatalog";
import { buildBookingIntentParams } from "@/lib/bookingIntent";
import SchoolLandingDetails from "./SchoolLandingDetails";
import { SCHOOL_LANDING_CSS } from "./schoolLandingStyles";
import SchoolGallery from "./SchoolGallery";
import SchoolHero from "./SchoolHero";
import { getSchoolPagePhotos, type PagePhoto } from "@/lib/pagePhotos/publicPages";
import { DEFAULT_PHOTO_RATIO } from "@/lib/couplesPortfolio";
import SchoolSessionGuide, { type SchoolFaq } from "./SchoolSessionGuide";
import SchoolClusterLinks from "./SchoolClusterLinks";
import ContentEventBeacon from "@/app/components/ContentEventBeacon";
import ContextualTestimonials from "@/app/components/ContextualTestimonials";
import { getContextualTestimonials, testimonialMatchesSchool } from "@/lib/testimonialsData";
import { getBlogPostSummaries } from "@/lib/professionalData";
import { detectSchoolLink } from "@/lib/portfolioCategoryContent";
import type { SchoolSpotsGuide } from "./schoolSpotsGuideTypes";
import JsonLd from "@/app/components/JsonLd";
import { serviceEntity, type OfferInput } from "@/lib/seo/schema";

// ── TYPES ─────────────────────────────────────────────────────────────────────

export type SchoolSpotPriority = "must-have" | "highly-recommended" | "recommended" | "seasonal";

export interface SchoolSpot {
  name: string;
  description: string;
  bestTime?: string;             // short best-time phrase, surfaced on the /spots page
  key?: string;                  // lib/schoolSpots key — enables tagged photos on the guide
  priority?: SchoolSpotPriority;
  role?: string;                 // where it sits in the session, e.g. "Where I start"
  details?: string[];            // long-form paragraphs for the location guide
  photoIdeas?: string[];         // suggested shots at this spot
  tip?: string;                  // photographer's tip for this spot
  notice?: { label: string; text: string }; // must-read callout, e.g. "Wind warning" or "Access"
  campusTip?: string;            // shorter tip for /grad-guide/campus-spots (defaults to tip)
  signature?: boolean;           // the guide's signature spot: larger photos
  guideLink?: { label: string; href: string }; // this place's own location guide, if one exists
}

export interface SchoolLandingData {
  school: string;                // "UC Berkeley"
  schoolShort: string;           // "Berkeley"
  schoolAliases?: string[];      // other names people search, e.g. ["USF", "USFCA"]; shown under the H1
  slug: keyof typeof PRICING_CATALOG.graduation.travelFees;
  city: string;                  // "Berkeley, CA"
  metaTitle: string;
  metaDescription: string;
  canonicalPath: string;         // "/grads/uc-berkeley"
  heroTagline: string;           // sentence under the h1
  bodyIntro: string;             // 2-3 sentences about the school
  spots: SchoolSpot[];           // 3–4 notable campus spots
  sessionNote?: string;          // optional timing/season note
  heroImage?: string;            // optional Supabase image URL
  bestTime?: string;             // campus-specific best time of day / light
  whatToWear?: string;           // campus-tuned wardrobe guidance
  faqs?: SchoolFaq[];            // 3–4 campus-specific Q&A (drives FAQPage schema)
  spotsGuide?: SchoolSpotsGuide; // long-form /spots location guide (else the compact list)
}

/** Recent journal posts about this campus, via the same matcher the posts use. */
export async function getSchoolRelatedPosts(slug: string, limit = 3) {
  const campusPath = `/grads/${slug}`;
  return (await getBlogPostSummaries("professional"))
    .filter((post) => detectSchoolLink(`${post.title} ${post.slug}`)?.href === campusPath)
    .slice(0, limit)
    .map(({ slug, title, cover_image_url, cover_image_alt }) => ({ slug, title, cover_image_url, cover_image_alt }));
}

/**
 * Share image for a campus page: the curated hero photo for that school, else
 * the static hero in data.ts, else the brand default. Pages call this from
 * generateMetadata and pass the result to the sync builders below.
 */
export async function schoolSocialImage(data: SchoolLandingData): Promise<SocialImage | undefined> {
  try {
    const hero = (await getSchoolPagePhotos(data.slug)).hero;
    if (hero) return { url: hero.image_url, alt: hero.alt, width: hero.width, height: hero.height };
  } catch (error) {
    console.error(`[school-metadata] could not read the hero photo for ${data.slug}`, error);
  }
  return data.heroImage ? { url: data.heroImage, alt: `${data.school} graduation portrait by SoloXSnaps` } : undefined;
}

export function buildSchoolMetadata(data: SchoolLandingData, image?: SocialImage): Metadata {
  return buildPageMetadata({
    title: data.metaTitle,
    description: data.metaDescription,
    path: data.canonicalPath,
    keywords: [
      `${data.school} graduation photographer`,
      `${data.schoolShort} grad photos`,
      `Bay Area graduation photographer`,
      `graduation photography ${data.city}`,
      "soloxsnaps",
    ],
    image,
  });
}

// ── TEMPLATE COMPONENT ────────────────────────────────────────────────────────

export type SchoolPosts = Awaited<ReturnType<typeof getSchoolRelatedPosts>>;
type SchoolProps = {
  data: SchoolLandingData;
  sessions?: {
    Details: (props: { posts: SchoolPosts }) => React.ReactElement;
    offers: OfferInput[];
    pricingHref: string;
  };
};

export default async function SchoolLandingTemplate({ data, sessions }: SchoolProps) {
  const contactParams = buildBookingIntentParams({
    sourcePage: "school-page",
    sessionType: "Graduation Portrait",
    school: data.school,
  });
  const [matchedTestimonials, pagePhotos, relatedPosts] = await Promise.all([
    getContextualTestimonials({ category: "grads", school: data.schoolShort }, 2),
    getSchoolPagePhotos(data.slug),
    getSchoolRelatedPosts(data.slug, sessions ? 4 : 3),
  ]);
  // Hero: the curated pool hero, else the optional static image in data.ts.
  const heroPhoto: PagePhoto | null = pagePhotos.hero ?? (data.heroImage
    ? { id: "static-hero", image_url: data.heroImage, alt: `${data.school} graduation portrait by soloxsnaps`, caption: null, ...DEFAULT_PHOTO_RATIO }
    : null);
  // Trust hierarchy: prefer this exact campus; otherwise fall back to the
  // regional grad pool. Only keep the school-specific heading when every card
  // shown is actually from this school — never put another campus's review
  // under "<School> grads". With no exact-school proof, the block degrades to
  // honest "Bay Area grads" copy instead.
  const schoolProof = matchedTestimonials.filter((testimonial) =>
    testimonialMatchesSchool(testimonial, data.schoolShort),
  );
  const isSchoolSpecific = schoolProof.length > 0;
  const testimonials = isSchoolSpecific ? schoolProof : matchedTestimonials;

  return (
    <main className="school-page">
      <ContentEventBeacon contentType="school_page" contentId={data.slug} />
      <style>{SCHOOL_LANDING_CSS}</style>

      {/* This campus's service, provided by the one business entity the
          homepage defines (no second ProfessionalService per campus). */}
      <JsonLd data={serviceEntity({
        name: `${data.school} Graduation Photography`,
        description: data.metaDescription,
        path: data.canonicalPath,
        serviceType: "Graduation photography",
        areaServed: [data.city, "San Francisco Bay Area"],
        image: heroPhoto?.image_url,
        offers: sessions?.offers,
      })} />
      <JsonLd data={buildBreadcrumbJsonLd([
        { name: "Home", path: "/" },
        { name: `${data.school} Graduation Photographer`, path: data.canonicalPath },
      ])} />

      {/* ── HERO + GALLERY ── real photos from this campus come first, so
           visitors see the work before the planning details. */}
      <SchoolHero
        school={data.school}
        aliases={data.schoolAliases}
        spotsHref={`${data.canonicalPath}/spots`}
        tagline={data.heroTagline}
        contactHref={`/contact?${contactParams}`}
        pricingHref={sessions?.pricingHref}
        photo={heroPhoto}
      />
      <SchoolGallery
        slug={data.slug}
        schoolShort={data.schoolShort}
        photos={pagePhotos.gallery}
        matchedCount={pagePhotos.matchedCount}
      />

      {sessions ? <sessions.Details posts={relatedPosts} /> : <SchoolLandingDetails
        schoolShort={data.schoolShort}
        slug={data.slug}
        bodyIntro={data.bodyIntro}
        sessionNote={data.sessionNote}
        spots={data.spots}
      />}

      {/* Per-campus depth: best time / light, campus-tuned wardrobe, and a
          campus FAQ (with FAQPage schema). One strong page beats thin per-topic
          pages — these render only when the campus data file provides them. */}
      <SchoolSessionGuide
        schoolShort={data.schoolShort}
        bestTime={data.bestTime}
        whatToWear={data.whatToWear}
        faqs={data.faqs}
      />

      {/* School-matched social proof — shows nothing until a matching, featured
          testimonial exists for this campus (or grads generally). The heading
          only claims this campus when the cards are actually from here. */}
      <ContextualTestimonials
        testimonials={testimonials}
        heading={
          isSchoolSpecific
            ? `${data.schoolShort} grads on working with me`
            : "What Bay Area grads say about working with me"
        }
        subheading={
          isSchoolSpecific
            ? `What recent ${data.school} graduates say about their session.`
            : "Recent graduates from across the Bay Area on their session with me."
        }
        tint
      />

      {/* Hub → spoke: route visitors (and link equity) from this campus money-page
          into the planning guides, FAQ, recent campus sessions, and sibling
          campuses. Spoke → hub already exists from the guides and journal posts. */}
      <SchoolClusterLinks
        slug={data.slug}
        schoolShort={data.schoolShort}
        relatedPosts={sessions ? [] : relatedPosts}
      />

      {/* ── CTA ───────────────────────────────────────────────────────────────── */}
      <section className="school-cta">
        <div className="school-shell">
          <div style={{ display: "flex", justifyContent: "center" }}>
            <div className="school-cta-card">
              <h2 className="school-cta-title">
                Ready to book your {data.schoolShort} grad session?
              </h2>
              <p className="school-cta-sub">
                Send the date, campus, and headcount. Most inquiries receive a response within 24 hours, with availability and next steps.
              </p>
              <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                <Link href={`/contact?${contactParams}`} className="school-link school-link--primary">
                  Inquire now
                </Link>
                <Link href="/pricing/grads" className="school-link school-link--ghost">
                  View full pricing
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
