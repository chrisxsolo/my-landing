// FAMILY LOCATIONS HUB  →  soloxsnaps.com/family-guide/locations
// Server component — metadata + CollectionPage/Breadcrumb JSON-LD. Summarizes
// each location and routes to the full, indexable location pages. Detailed copy
// lives on the individual pages, not here.

import { PUBLIC_PHOTO_SIZES } from "@/lib/publicPhotoSizes";
import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import GuideJumpLinks from "@/app/components/GuideJumpLinks";
import Link from "next/link";
import { buildBreadcrumbJsonLd } from "@/lib/breadcrumbs";
import { FAMILY_GUIDE_CSS } from "@/lib/familyGuide/styles";
import { locationDisplayName } from "@/lib/familyGuide/types";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import { getPhotographedFamilyLocations, type PhotographedFamilyLocation } from "@/lib/familyGuide/photographedLocations";

const SITE_URL = "https://www.soloxsnaps.com";
const PATH = "/family-guide/locations";
const FAMILY_CONTACT = "/contact?sessionType=Family+Session";

const TITLE = "Best Family Photo Locations in San Francisco and the Bay Area";

/** Names only the locations that have family photos, so the description stays true. */
function describeLocations(locations: PhotographedFamilyLocation[]): string {
  const names = new Intl.ListFormat("en", { type: "conjunction" }).format(locations.map(locationDisplayName));
  return `Family photo locations I've photographed in San Francisco and the Bay Area: ${names}. Each guide covers the fit, light, and what to wear.`;
}

export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata({
    title: TITLE,
    description: describeLocations(await getPhotographedFamilyLocations()),
    path: PATH,
    keywords: [
      "best family photo locations in San Francisco",
      "family photography locations Bay Area",
      "family photo locations San Francisco",
      "San Francisco family photographer",
      "Bay Area family photographer",
    ],
  });
}

// ISR: database guides (approved Content Engine proposals) join the hand-written
// ones; publishing a guide revalidates this page.
export const revalidate = 3600;

export default async function FamilyLocationsHubPage() {
  const locations = await getPhotographedFamilyLocations();

  const breadcrumbLd = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Family Guide", path: "/family-guide" },
    { name: "Family Photo Locations", path: PATH },
  ]);

  const collectionLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: TITLE,
    description: describeLocations(locations),
    isPartOf: { "@type": "WebSite", name: "soloxsnaps", url: SITE_URL },
    mainEntity: {
      "@type": "ItemList",
      name: "Family photo locations",
      numberOfItems: locations.length,
      itemListElement: locations.map((loc, index) => ({
        "@type": "ListItem",
        position: index + 1,
        url: `${SITE_URL}${loc.canonicalPath}`,
        name: `${locationDisplayName(loc)} family photography`,
      })),
    },
  };

  return (
    <main className="fg-page">
      <style>{FAMILY_GUIDE_CSS}</style>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionLd).replace(/</g, "\\u003c") }} />

      {/* ── Breadcrumbs ──────────────────────────────────────────────────── */}
      <nav className="fg-crumbs fg-shell" aria-label="Breadcrumb">
        <ol>
          <li><Link href="/">Home</Link><span className="fg-crumb-sep" aria-hidden="true">/</span></li>
          <li><Link href="/family-guide">Family Guide</Link><span className="fg-crumb-sep" aria-hidden="true">/</span></li>
          <li aria-current="page">Family Photo Locations</li>
        </ol>
      </nav>

      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="fg-hero" style={{ paddingTop: 28 }}>
        <div className="fg-shell" style={{ position: "relative", zIndex: 1 }}>
          <p className="fg-kicker fg-afu1"><span className="fg-kicker-dot fg-dot" /> Family Photo Locations</p>
          <h1 className="fg-h1 fg-afu2">Best Family Photo Locations in San Francisco and the Bay Area</h1>
          <GuideJumpLinks
            label="Choose a location"
            links={locations.map((location) => ({ title: locationDisplayName(location), href: location.canonicalPath }))}
          />
          <p className="fg-sub fg-afu3">
            The right spot depends on your family — the ages of your kids, how much walking feels
            comfortable, any accessibility needs, the scenery you love, and the time of year. Weather,
            wind, and light shift things too. Every location below is somewhere I&rsquo;ve
            photographed a family session, with its own gallery. I provide posing and activity
            guidance throughout while keeping the session natural, candid, and lifestyle-focused.
          </p>
          <div className="fg-actions fg-afu4">
            <Link href={FAMILY_CONTACT} className="fg-btn fg-btn--primary">Book a Session →</Link>
            <Link href="/family-guide" className="fg-btn fg-btn--ghost">Back to the family guide</Link>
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
                  <OptimizedPhoto src={loc.cover.image_url} alt={loc.cover.alt} sizes={PUBLIC_PHOTO_SIZES.locationCard} quality={75} />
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
                  <span className="fg-loc-link">View {locationDisplayName(loc)} family photography →</span>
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
            <p className="fg-cta-sub">Tell me about your family and the look you want — I&rsquo;ll help you choose the right spot, time, and pacing.</p>
            <div className="fg-cta-actions">
              <Link href={FAMILY_CONTACT} className="fg-btn fg-btn--ongreen">Book a Session →</Link>
              <Link href="/pricing/families" className="fg-btn fg-btn--onghost">See family pricing</Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
