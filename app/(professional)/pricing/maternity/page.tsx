// ─────────────────────────────────────────────────────────────────────────────
// MATERNITY PRICING PAGE  →  soloxsnaps.com/pricing/maternity
// ─────────────────────────────────────────────────────────────────────────────
// Same structure as the elopement and family rates pages:
//   1. Header      — portrait, current rate, and session choices
//   2. Details     — Booking / Session / Travel
//   3. Package     — Maternity Session (text left, photo right)
//   4. Testimonials, CTA strip
//
// Every number comes from PRICING_CATALOG.maternity. Photos are picked from
// maternity-titled portfolio images (lib/pricingPhotos) unless the
// pricing_maternity_* site settings override them.
//
// ─────────────────────────────────────────────────────────────────────────────

import { BookingDetails, ServiceHeader } from "../ServiceHeader";
import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import type { CSSProperties } from "react";
import Link from "next/link";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import ContextualTestimonials from "@/app/components/ContextualTestimonials";
import { getPortfolioData, getSiteSettings } from "@/lib/professionalData";
import { getMaternityPricingPhotos, PRICING_PHOTO_SIZES } from "@/lib/pricingPhotos";
import { getContextualTestimonials } from "@/lib/testimonialsData";
import { buildBookingIntentParams } from "@/lib/bookingIntent";
import styles from "@/app/(professional)/pricing/Pricing.module.css";
import { formatCurrency } from "@/lib/pricing";
import { PRICING_CATALOG, getBookingPolicyItems } from "@/lib/pricingCatalog";
import JsonLd from "@/app/components/JsonLd";
import { serviceEntity } from "@/lib/seo/schema";

// Cached/ISR: refreshed at most hourly, or immediately on admin content saves
// (POST /api/admin/revalidate).
export const revalidate = 3600;

const maternity = PRICING_CATALOG.maternity;
const TURNAROUND_WEEKS = PRICING_CATALOG.standardTurnaroundDays / 7;
const DURATION_LABEL = `${maternity.durationMinutes / 60}-hour session`;

export const metadata: Metadata = buildPageMetadata({
  title: "Bay Area Maternity Photography Pricing",
  description: `Bay Area maternity photography: ${formatCurrency(maternity.price)} for a ${DURATION_LABEL} with your partner and immediate family, guided posing, and ${maternity.minimumImages}+ edited images.`,
  path: "/pricing/maternity",
});

const mediaVars = {
  "--pricing-media-h": "580px",
  "--pricing-media-h-mobile": "400px",
  "--pricing-media-pos": "center 35%",
} as CSSProperties;

const INQUIRY_HREF = `/contact?${buildBookingIntentParams({
  sourcePage: "maternity-pricing",
  sessionType: "Maternity Session",
}).toString()}`;

const included = [
  DURATION_LABEL,
  `${maternity.locations} location`,
  `${maternity.outfits} outfit`,
  "Partner and immediate family included",
  "Professional posing guidance",
  `Minimum ${maternity.minimumImages} professionally edited images`,
  "Private online gallery",
  `Standard ${TURNAROUND_WEEKS}-week turnaround`,
];

const addOns = [
  { label: maternity.addOns.extraOutfit.label, price: `+${formatCurrency(maternity.addOns.extraOutfit.price)}` },
  { label: maternity.addOns.secondLocation.label, price: `+${formatCurrency(maternity.addOns.secondLocation.price)}` },
  { label: maternity.addOns.expedited.label, price: `+${formatCurrency(maternity.addOns.expedited.price)}` },
  { label: maternity.addOns.travel.label, price: "based on distance" },
];

const infoCards = [
  { heading: "Booking", items: getBookingPolicyItems(), },
  {
    heading: "Session",
    items: [
      "Most people book between 28 and 34 weeks.",
      "Posing is guided the whole way, including where to put your hands.",
      "Location and timing are planned around light before shoot day.",
    ],
  },
  {
    heading: "Travel",
    items: [
      "San Francisco locations are included.",
      "Locations outside San Francisco may include a travel fee based on distance.",
    ],
  },
];

export default async function MaternityPricingPage() {
  const [{ images }, siteSettings, testimonials] = await Promise.all([
    getPortfolioData(),
    getSiteSettings(),
    getContextualTestimonials({ category: "families", tag: "maternity" }, 2),
  ]);
  const { heroImage, packageImage } = getMaternityPricingPhotos(images, siteSettings);

  return (
    <main className={styles.pricingModern} style={mediaVars}>
      <JsonLd data={serviceEntity({
        name: "Maternity Photography",
        description: String(metadata.description),
        path: "/pricing/maternity",
        serviceType: "Maternity photography",
        offers: [{ name: maternity.label, price: maternity.price, description: DURATION_LABEL }],
      })} />

      <ServiceHeader
        title="Maternity session pricing"
        image={heroImage}
        imageAlt={images.find((photo) => photo.image_url === heroImage)?.alt || "Maternity portrait by SoloXSnaps"}
        description="A relaxed, guided session for you, your partner, and the people closest to you, planned around soft light and a pace that stays comfortable."
        priceLabel="Session"
        price={maternity.price}
        priceDetail={DURATION_LABEL}
        options={[
          { href: "#session", label: maternity.label, detail: `${maternity.minimumImages}+ edited images · Partner and immediate family included` },
        ]}
        bookingHref={INQUIRY_HREF}
        bookingLabel="Book a Session"
      />
      <BookingDetails items={infoCards} />

      <section
        className={`${styles.pricingShell} ${styles.pricingPackage}`}
        style={packageImage ? undefined : { gridTemplateColumns: "minmax(0, 1fr)" }}
      >
        <div id="session" className={styles.pricingPackageContent} data-reveal>
          <p className={styles.pricingKicker}>One session, everything included</p>
          <h2>{maternity.label}</h2>
          <p className={styles.pricingCopy}>
            For expecting parents who want natural, flattering portraits, with room for a partner, older
            siblings, or a pregnancy announcement.
          </p>

          <ul>
            {included.map((item) => <li key={item}>{item}</li>)}
          </ul>

          <div className={styles.pricingAddons}>
            <p className={styles.pricingKicker}>Add-ons</p>
            {addOns.map(({ label, price }) => (
              <div key={label} className={styles.pricingRow}>
                <span>{label}</span><span>{price}</span>
              </div>
            ))}
          </div>

          <div className={styles.pricingInvestment}>
            <div>
              <p className={styles.pricingKicker}>Investment</p>
              <p className={styles.pricingPrice}>{formatCurrency(maternity.price)}</p>
              <p className={styles.pricingMeta}>plus any add-ons and travel</p>
            </div>
            <Link href={INQUIRY_HREF} className={styles.pricingLink}>Book This Session</Link>
          </div>
        </div>

        {packageImage && (
          <div className={styles.pricingPackageMedia} data-reveal>
            <OptimizedPhoto
              src={packageImage}
              alt="Bay Area maternity portrait of expecting parents by SoloXSnaps"
              sizes={PRICING_PHOTO_SIZES.package}
              loading="eager"
            />
          </div>
        )}
      </section>

      <ContextualTestimonials
        testimonials={testimonials}
        heading="From families who booked"
        subheading="How the session felt, in their words."
      />

      <section className={`${styles.pricingShell} ${styles.pricingCta}`}>
        <div className={styles.pricingCtaPanel} data-reveal>
          <div>
            <p className={styles.pricingKicker}>Ready for maternity photos?</p>
            <h2 className={styles.pricingTitle} style={{ fontSize: 38 }}>
              Send your due date, who&rsquo;s joining, and a location you love.
            </h2>
            <p className={styles.pricingCopy}>
              Planning a larger family session instead?{" "}
              <Link href="/pricing/families">See family pricing</Link> or read the{" "}
              <Link href="/family-guide">family photo guide</Link>.
            </p>
          </div>
          <Link href={INQUIRY_HREF} className={styles.pricingLink}>Send Inquiry</Link>
        </div>
      </section>
    </main>
  );
}
