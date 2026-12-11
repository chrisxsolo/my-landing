// COUPLES LOCATIONS HUB  →  soloxsnaps.com/couples-guide/locations
// Server component — metadata + CollectionPage/Breadcrumb JSON-LD. Summarizes each
// location and routes to the full, indexable location pages. Detailed copy lives on
// the individual pages, not here. Every location listed has a real couples session
// behind it, and the description names them from the live list so it can't go stale.

import { PUBLIC_PHOTO_SIZES } from "@/lib/publicPhotoSizes";
import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import GuideJumpLinks from "@/app/components/GuideJumpLinks";
import Link from "next/link";
import { buildBreadcrumbJsonLd } from "@/lib/breadcrumbs";
import { COUPLES_GUIDE_CSS } from "@/lib/couplesGuide/styles";
import { locationDisplayName } from "@/lib/couplesGuide/types";
import { getCouplesLocationListing } from "@/lib/locations/guideListings";
import { getCouplesLocationCovers } from "@/lib/couplesGuide/featuredLocations";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";

const SITE_URL = "https://www.soloxsnaps.com";
const PATH = "/couples-guide/locations";
const COUPLES_CONTACT = "/contact?sessionType=Couples+Session";

const TITLE = "Best Couples Photo Locations in San Francisco";

type ListedLocation = Awaited<ReturnType<typeof getCouplesLocationListing>>[number];

function describeLocations(locations: ListedLocation[]): string {
  const names = new Intl.ListFormat("en", { type: "conjunction" }).format(locations.map(locationDisplayName));
  return `Couples photo locations I've photographed in San Francisco and around the Bay Area: ${names}. Each guide covers the light, outfits, and timing from a real session.`;
}

export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata({
    title: TITLE,
    description: describeLocations(await getCouplesLocationListing()),
    path: PATH,
    keywords: [
      "best couples photo locations San Francisco",
      "couples photography locations Bay Area",
      "couples photo locations San Francisco",
      "San Francisco couples photographer",
      "engagement photo locations San Francisco",
    ],
  });
}

// ISR: database guides (approved Content Engine proposals) join the hand-written
// ones; publishing a guide revalidates this page.
export const revalidate = 3600;

export default async function CouplesLocationsHubPage() {
  const locations = await getCouplesLocationListing();
  const covers = await getCouplesLocationCovers(locations.map((loc) => loc.slug));

  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Couples Guide", path: "/couples-guide" },
    { name: "Couples Photo Locations", path: PATH },
  ]);

  const collectionLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: TITLE,
    description: describeLocations(locations),
    isPartOf: { "@type": "WebSite", name: "soloxsnaps", url: SITE_URL },
    mainEntity: {
      "@type": "ItemList",
      name: "Couples photo locations",
      numberOfItems: locations.length,
      itemListElement: locations.map((loc, index) => ({
        "@type": "ListItem",
        position: index + 1,
        url: `${SITE_URL}${loc.canonicalPath}`,
        name: `${locationDisplayName(loc)} couples photography`,
      })),
    },
  };

  return (
    <main className="fg-page">
      <style>{COUPLES_GUIDE_CSS}</style>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionLd).replace(/</g, "\\u003c") }} />

      {/* ── Breadcrumbs ──────────────────────────────────────────────────── */}
      <nav className="fg-crumbs fg-shell" aria-label="Breadcrumb">
        <ol>
          <li><Link href="/">Home</Link><span className="fg-crumb-sep" aria-hidden="true">/</span></li>
          <li><Link href="/couples-guide">Couples Guide</Link><span className="fg-crumb-sep" aria-hidden="true">/</span></li>
          <li aria-current="page">Couples Photo Locations</li>
        </ol>
      </nav>

      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="fg-hero" style={{ paddingTop: 28 }}>
        <div className="fg-shell" style={{ position: "relative", zIndex: 1 }}>
          <p className="fg-kicker fg-afu1"><span className="fg-kicker-dot fg-dot" /> Couples Photo Locations</p>
          <h1 className="fg-h1 fg-afu2">Best Couples Photo Locations in San Francisco</h1>
          <GuideJumpLinks
            label="Choose a location"
            links={locations.map((location) => ({ title: locationDisplayName(location), href: location.canonicalPath }))}
          />
          <p className="fg-sub fg-afu3">
            Every location on this page is somewhere I&rsquo;ve photographed a couples session, so
            the photos and the advice come from real shoots. The right spot depends on the two of
            you: the atmosphere you want, architecture versus nature, how much privacy you&rsquo;d
            like, and how far you want to walk. Whether that&rsquo;s grand columns, a eucalyptus
            grove, a city pier, a formal garden, or a coastal bluff, there&rsquo;s a fit here. I guide the posing,
            movement, and pacing throughout, so the session stays natural and relaxed.
          </p>
          <div className="fg-actions fg-afu4">
            <Link href={COUPLES_CONTACT} className="fg-btn fg-btn--primary">Book a Session →</Link>
            <Link href="/couples-guide" className="fg-btn fg-btn--ghost">Back to the couples guide</Link>
          </div>
        </div>
      </section>

      {/* ── Location cards ───────────────────────────────────────────────── */}
      <section className="fg-section">
        <div className="fg-shell--wide">
          <div className="fg-locs">
            {locations.map((loc) => (
              <Link key={loc.slug} href={loc.canonicalPath} className="fg-loc" data-reveal data-delay="1">
                <div className="fg-loc-media">
                  {covers[loc.slug] ? (
                    <OptimizedPhoto src={covers[loc.slug].image_url} alt={covers[loc.slug].alt || loc.heroAlt} sizes={PUBLIC_PHOTO_SIZES.locationCard} loading="lazy" quality={75} />
                  ) : (
                    <div className="fg-loc-ph"><span aria-hidden="true">💞</span><p>{locationDisplayName(loc)}</p></div>
                  )}
                </div>
                <div className="fg-loc-body">
                  <span className="fg-loc-region">{loc.region}</span>
                  <h2 className="fg-loc-title">{locationDisplayName(loc)}</h2>
                  <p className="fg-loc-area">{loc.area}</p>
                  <p className="fg-loc-desc">{loc.cardSummary}</p>
                  <div className="fg-loc-meta">
                    <div><b>Best for:</b> {loc.bestFor}</div>
                    <div><b>Light:</b> {loc.lightingChar}</div>
                    <div><b>Access:</b> {loc.accessNote}</div>
                  </div>
                  <span className="fg-loc-link">View {locationDisplayName(loc)} couples photography →</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ──────────────────────────────────────────────────────────── */}
      <section className="fg-cta">
        <div className="fg-shell">
          <div className="fg-cta-card glass-shimmer" data-reveal>
            <h2 className="fg-cta-title">Not sure which location fits?</h2>
            <p className="fg-cta-sub">Tell me about the two of you and the look you want — I&rsquo;ll help you choose the right spot, time, and pacing.</p>
            <div className="fg-cta-actions">
              <Link href={COUPLES_CONTACT} className="fg-btn fg-btn--ongreen">Book a Session →</Link>
              <Link href="/pricing/couples" className="fg-btn fg-btn--onghost">See couples pricing</Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
