// ─────────────────────────────────────────────────────────────────────────────
// RATES LANDING PAGE  →  soloxsnaps.com/pricing
// One card per service, each linking to its detail page.
// ─────────────────────────────────────────────────────────────────────────────

import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import Link from "next/link";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import { getPortfolioData, getSiteSettings } from "@/lib/professionalData";
import { formatCurrency } from "@/lib/pricing";
import { PRICING_CATALOG } from "@/lib/pricingCatalog";
import { getPricingCardPhotos, PRICING_PHOTO_SIZES } from "@/lib/pricingPhotos";
import { PUBLIC_SERVICES } from "@/lib/serviceRegistry";
import styles from "@/app/(professional)/pricing/Pricing.module.css";
import catalog from "./SessionCatalog.module.css";
import JsonLd from "@/app/components/JsonLd";
import { webPageEntity } from "@/lib/seo/schema";

const graduationPricing = PRICING_CATALOG.graduation;
const familyPricing = PRICING_CATALOG.families;
const couplesPricing = PRICING_CATALOG.couples;
const elopementPricing = PRICING_CATALOG.elopement;
const maternityPricing = PRICING_CATALOG.maternity;

// Cached/ISR: refreshed at most hourly, or immediately on admin content saves
// (POST /api/admin/revalidate).
export const revalidate = 3600;

export const metadata: Metadata = buildPageMetadata({
  title: "Bay Area Photography Pricing & Session Rates",
  description: `Photography pricing for San Francisco and the Bay Area: graduation sessions from ${formatCurrency(graduationPricing.packages.mini.price)}, couples from ${formatCurrency(couplesPricing.packages.mini.price)}, plus family, maternity, and elopement rates by Chris Solorzano.`,
  path: "/pricing",
});

// Services sold but not given a card above (event coverage) still get a
// crawlable link here, so no indexable rates page is orphaned.
const ALSO_AVAILABLE = PUBLIC_SERVICES.filter((service) => !service.onPricingHub);

const RATES = [
  {
    slug:    "grads",
    href:    "/pricing/grads",
    heading: "Graduation",
    copy:    `Senior portraits and graduation day coverage. One-hour sessions are ${formatCurrency(graduationPricing.packages.standard.price)}, with group rates and rush delivery available.`,
    cta:     "See grad pricing",
    chips:   [`From ${formatCurrency(graduationPricing.packages.mini.price)} / ${graduationPricing.packages.mini.durationMinutes}-min mini`, `${graduationPricing.standardMinimumImages}+ edited images with the one-hour session`, "Bay Area locations"],
  },
  {
    slug:    "couples",
    href:    "/pricing/couples",
    heading: "Couples",
    copy:    `Anniversary photos, engagement sessions, lifestyle portraits, and proposal coverage. Sessions from ${couplesPricing.packages.mini.durationMinutes} minutes to ${couplesPricing.packages.engagement.durationMinutes}+ minutes across Bay Area locations.`,
    cta:     "See couples pricing",
    chips:   [`From ${formatCurrency(couplesPricing.packages.mini.price)}`, `${couplesPricing.packages.mini.minimumImages}+ edited images`, "Guided posing"],
  },
  {
    slug:    "families",
    href:    "/pricing/families",
    heading: "Families",
    copy:    "Relaxed family sessions with enough structure for everyone — kids, grandparents, and everyone who says they feel awkward in photos.",
    cta:     "See family pricing",
    chips:   [`From ${formatCurrency(familyPricing.packages.standard.price)}`, "Guided session", "Family-friendly pacing"],
  },
  {
    slug:    "maternity",
    href:    "/pricing/maternity",
    heading: "Maternity",
    copy:    `A ${maternityPricing.durationMinutes / 60}-hour guided session with your partner and immediate family included, at one location, with ${maternityPricing.minimumImages}+ edited images.`,
    cta:     "See maternity pricing",
    chips:   [formatCurrency(maternityPricing.price), `${maternityPricing.minimumImages}+ edited images`, "Partner & family included"],
  },
  {
    slug:    "elopements",
    href:    "/pricing/elopements",
    heading: "Elopements",
    copy:    `Courthouse weddings, intimate ceremonies, and small elopements. ${elopementPricing.durationMinutes / 60} hours covering the ceremony, couple portraits afterward, and family or small-group photos.`,
    cta:     "See elopement pricing",
    chips:   [`From ${formatCurrency(elopementPricing.startingPrice)}`, `${elopementPricing.minimumImages}+ edited images`, `${elopementPricing.durationMinutes / 60} hours of coverage`],
  },
] as const;

export default async function RatesPage() {
  const [{ images }, siteSettings] = await Promise.all([getPortfolioData(), getSiteSettings()]);

  const bgMap = getPricingCardPhotos(images, siteSettings);

  return (
    <main className={styles.ratesRoot}>
      <JsonLd data={webPageEntity({
        type: "CollectionPage", name: String(metadata.title), path: "/pricing",
        description: String(metadata.description),
      })} />
      {/* ── PAGE HEADER ───────────────────────────────────────────────────────── */}
      <section className={styles.ratesShell}>
        <header className={catalog.header}>
          <h1>Session <em>pricing</em></h1>
          <p>Compare Bay Area photography sessions. Choose a session to see packages, coverage, and booking details.</p>
        </header>
      </section>

      <section className={`${styles.ratesShell} ${catalog.list}`} aria-label="Session types">
        {RATES.map(({ slug, href, heading, copy, cta, chips: [price, ...details] }) => (
          <Link key={slug} href={href} className={catalog.row} data-reveal aria-label={`${heading} pricing: ${price}`}>
            {bgMap[slug] && (
              <div className={catalog.photo}>
                <OptimizedPhoto src={bgMap[slug]} alt="" sizes={PRICING_PHOTO_SIZES.card} loading="eager" quality={85} />
              </div>
            )}
            <div className={catalog.summary}>
              <h2>{heading}</h2>
              <p className={catalog.price}>{price}</p>
            </div>
            <div className={catalog.details}>
              <p>{copy}</p>
              <p className={catalog.inclusions}>{details.join(" · ")}</p>
              <span className={catalog.link}>{cta} <span aria-hidden="true">→</span></span>
            </div>
          </Link>
        ))}
      </section>

      {/* ── BOTTOM NOTE ───────────────────────────────────────────────────────── */}
      <section className={`${styles.ratesShell} ${styles.ratesFooterNote}`} style={{ animationDelay: "0.56s" }}>
        {ALSO_AVAILABLE.length > 0 ? (
          <p>
            Also available:{" "}
            {ALSO_AVAILABLE.map((service, i) => (
              <span key={service.id}>
                {i > 0 ? ", " : ""}
                <Link href={service.pricingPath} className={styles.ratesInlineLink}>
                  {service.label.toLowerCase()} coverage pricing →
                </Link>
              </span>
            ))}
          </p>
        ) : null}
        <p>
          Questions before booking?{" "}
          <Link href="/contact" className={styles.ratesInlineLink}>Send an inquiry →</Link>
        </p>
      </section>
    </main>
  );
}
