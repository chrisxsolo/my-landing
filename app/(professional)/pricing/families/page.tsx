// ─────────────────────────────────────────────────────────────────────────────
// FAMILY PRICING PAGE  →  soloxsnaps.com/pricing/families
// ─────────────────────────────────────────────────────────────────────────────
// WHAT'S ON THIS PAGE (top to bottom):
//   1. Header      — portrait, current rate, and session choices
//   2. Details     — Booking / Session flow / Travel
//   3. Package     — Family Session (text left, photo right)
//   4. Package     — Extended Family Session (photo left, text right)
//   5. CTA strip   — "Ready for family photos?" at the bottom
//
// TO CHANGE THE PHOTO SIZES: edit the `mediaVars` object below
//   → --pricing-media-h         desktop photo height
//   → --pricing-media-h-mobile  mobile photo height
//
// ─────────────────────────────────────────────────────────────────────────────

import { BookingDetails, ServiceHeader } from "../ServiceHeader";
import { pricingInquiryHref } from "@/lib/serviceRegistry";
import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import Link from "next/link";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import { getPortfolioData, getSiteSettings } from "@/lib/professionalData";
import type { CSSProperties } from "react";
import { getFamilyPricingPhotos, PRICING_PHOTO_SIZES } from "@/lib/pricingPhotos";
import styles from "@/app/(professional)/pricing/Pricing.module.css";
import { formatCurrency } from "@/lib/pricing";
import { PRICING_CATALOG, getBookingPolicyItems } from "@/lib/pricingCatalog";
import ContextualTestimonials from "@/app/components/ContextualTestimonials";
import { getContextualTestimonials } from "@/lib/testimonialsData";
import JsonLd from "@/app/components/JsonLd";
import { serviceEntity } from "@/lib/seo/schema";

// Cached/ISR: refreshed at most hourly, or immediately on admin content saves
// (POST /api/admin/revalidate).
export const revalidate = 3600;

const INQUIRY_HREF = pricingInquiryHref("families");

// ── SEO metadata (tab title + Google description) ────────────────────────────
export const metadata: Metadata = buildPageMetadata({
  title: "Bay Area Family Photography Pricing",
  description: `Bay Area family photography pricing: a ${PRICING_CATALOG.families.packages.standard.durationMinutes}-minute Family Session from $${PRICING_CATALOG.families.packages.standard.price} or a ${PRICING_CATALOG.families.packages.extended.durationMinutes}-minute Extended Family Session at $${PRICING_CATALOG.families.packages.extended.price}, with guided posing.`,
  path: "/pricing/families",
});

// ── PACKAGE PHOTO SIZING ─────────────────────────────────────────────────────
// Read by Pricing.module.css (.pricingPackageMedia) via CSS custom properties.
const mediaVars = {
  "--pricing-media-h": "560px",
  "--pricing-media-h-mobile": "390px",
} as CSSProperties;
const familyPricing = PRICING_CATALOG.families;

// ── ADD-ONS LIST ──────────────────────────────────────────────────────────────
// Shown below each package's bullet list.
// To add/remove items: edit this array. Format: { label, price }
const addOns = [
  familyPricing.addOns.extraLocation,
  familyPricing.addOns.expedited,
  familyPricing.addOns.extendedFamily,
  familyPricing.addOns.extra30Minutes,
];

// ── INFO CARDS (Booking / Session flow / Travel) ─────────────────────────────
// Booking details shown between the header and the packages.
// To edit: change heading or items strings.
const infoCards = [
  {
    heading: "Booking",
    items: getBookingPolicyItems(),
  },
  {
    heading: "Session flow",
    items: ["Session length depends on the package.", "Kids get time to warm up.", "Location and timing are planned before shoot day."],
  },
  {
    heading: "Travel",
    items: ["San Francisco locations are included.", "Locations outside San Francisco may include a travel fee based on distance."],
  },
];

export default async function FamilyPricingPage() {
  // ── PORTFOLIO IMAGES ────────────────────────────────────────────────────────
  // Images come from Supabase. Falls back through options until it finds one.
  // To set a specific image: go to Supabase → Table Editor → site_settings
  //   and set pricing_family_session_image or pricing_family_extended_image to a URL.
  const [{ images }, siteSettings, testimonials] = await Promise.all([
    getPortfolioData(),
    getSiteSettings(),
    getContextualTestimonials({ category: "families" }, 2),
  ]);
  const { sessionImage, extendedImage, heroImage } = getFamilyPricingPhotos(images, siteSettings);

  return (
    <main className={styles.pricingModern} style={mediaVars}>
      <JsonLd data={serviceEntity({
        name: "Family Photography",
        description: String(metadata.description),
        path: "/pricing/families",
        serviceType: "Family photography",
        offers: Object.values(familyPricing.packages).map((pkg) => ({
          name: pkg.label, price: pkg.price, description: `${pkg.durationMinutes} minute session`,
        })),
      })} />

      <ServiceHeader
        title="Family session pricing"
        image={heroImage}
        imageAlt={images.find((photo) => photo.image_url === heroImage)?.alt || "Family portrait by SoloXSnaps"}
        description="Relaxed sessions with enough structure for kids, grandparents, and everyone who says they feel awkward in photos."
        price={familyPricing.packages.standard.price}
        priceDetail={`Up to ${familyPricing.packages.standard.durationMinutes} minutes`}
        options={Object.entries(familyPricing.packages).map(([key, pkg]) => ({
          href: `#${key}`, label: pkg.label,
          detail: `${formatCurrency(pkg.price)} · Up to ${pkg.durationMinutes} minutes · ${pkg.minimumImages}+ edited images`,
        }))}
        bookingHref={INQUIRY_HREF}
        bookingLabel="Book a Session"
      />
      <BookingDetails items={infoCards} />

      {/* ── FAMILY SESSION PACKAGE ────────────────────────────────────────────
           Text on the left, photo on the right.
           To change included items: edit the array in the ul below.
           To change the price: find "$350" and update.
           sessionImage comes from Supabase (see image logic above). */}
      <section className={`${styles.pricingShell} ${styles.pricingPackage}`}>
        <div id="standard" className={styles.pricingPackageContent} data-reveal>
          <p className={styles.pricingKicker}>Quick and clean</p>
          <h2>Family Session</h2>
          <p className={styles.pricingCopy}>
            Ideal for families who want updated photos without a long session or overstimulation.
          </p>

          {/* What's included — add/remove items here */}
          <ul>
            {[
              `Up to ${familyPricing.packages.standard.durationMinutes} minutes`,
              "One location",
              "Guided, relaxed session",
              `Minimum ${familyPricing.packages.standard.minimumImages} professionally edited images`,
              "Private online gallery",
              `Up to ${PRICING_CATALOG.standardTurnaroundDays / 7}-week standard turnaround`,
            ].map((item) => <li key={item}>{item}</li>)}
          </ul>

          {/* Add-ons list — defined in the addOns array at the top of the file */}
          <div className={styles.pricingAddons}>
            <p className={styles.pricingKicker}>Add-ons</p>
            {addOns.map(({ label, displayPrice }) => (
              <div key={label} className={styles.pricingRow}>
                <span>{label}</span><span>{displayPrice}</span>
              </div>
            ))}
          </div>

          {/* Investment block — change "$350" and "starting from" here */}
          <div className={styles.pricingInvestment}>
            <div>
              <p className={styles.pricingKicker}>Investment</p>
              <p className={styles.pricingPrice}>{formatCurrency(familyPricing.packages.standard.price)}</p>
              <p className={styles.pricingMeta}>starting from</p>
            </div>
            <Link href={INQUIRY_HREF} className={styles.pricingLink}>Book This Session</Link>
          </div>
        </div>

        {/* Session photo — set via Supabase site_settings.pricing_family_session_image */}
        {sessionImage && (
          <div className={styles.pricingPackageMedia} data-reveal>
            <OptimizedPhoto
              src={sessionImage}
              alt="Bay Area family portrait by soloxsnaps"
              sizes={PRICING_PHOTO_SIZES.package}
              loading="eager"
            />
          </div>
        )}
      </section>

      {/* ── EXTENDED FAMILY SESSION PACKAGE ───────────────────────────────────
           data-reverse="true" = photo on LEFT, text on RIGHT.
           extendedImage comes from Supabase (see image logic above).
           To change the price: find "$500" below and update. */}
      <section className={`${styles.pricingShell} ${styles.pricingPackage}`} data-reverse="true">
        {/* Extended session photo — set via Supabase site_settings.pricing_family_extended_image */}
        {extendedImage && (
          <div className={styles.pricingPackageMedia} data-reveal>
            <OptimizedPhoto
              src={extendedImage}
              alt="Extended family portrait by soloxsnaps"
              sizes={PRICING_PHOTO_SIZES.secondary}
              loading="eager"
            />
          </div>
        )}

        <div id="extended" className={styles.pricingPackageContent} data-reveal>
          <p className={styles.pricingKicker}>More breathing room</p>
          <h2>Extended Family Session</h2>
          <p className={styles.pricingCopy}>
            Best for larger families, younger kids, or anyone who wants more variety and flexibility.
          </p>

          {/* What's included — add/remove items here */}
          <ul>
            {[
              `Up to ${familyPricing.packages.extended.durationMinutes} minutes`,
              "One location",
              "More time for kids to warm up",
              "Greater variety of groupings and moments",
              `Minimum ${familyPricing.packages.extended.minimumImages} professionally edited images`,
              "Private online gallery",
              `Up to ${PRICING_CATALOG.standardTurnaroundDays / 7}-week standard turnaround`,
            ].map((item) => <li key={item}>{item}</li>)}
          </ul>

          {/* Add-ons list — same list used for both packages */}
          <div className={styles.pricingAddons}>
            <p className={styles.pricingKicker}>Add-ons</p>
            {addOns.map(({ label, displayPrice }) => (
              <div key={label} className={styles.pricingRow}>
                <span>{label}</span><span>{displayPrice}</span>
              </div>
            ))}
          </div>

          {/* Investment block — change "$500" and "starting from" here */}
          <div className={styles.pricingInvestment}>
            <div>
              <p className={styles.pricingKicker}>Investment</p>
              <p className={styles.pricingPrice}>{formatCurrency(familyPricing.packages.extended.price)}</p>
              <p className={styles.pricingMeta}>starting from</p>
            </div>
            <Link href={INQUIRY_HREF} className={styles.pricingLink}>Book This Session</Link>
          </div>
        </div>
      </section>

      <ContextualTestimonials
        testimonials={testimonials}
        heading="Families who booked a session"
        subheading="Parents and grandparents on how the session actually went."
      />

      {/* ── BOTTOM CTA STRIP ──────────────────────────────────────────────────
           The panel at the very bottom before the footer.
           To change the heading: edit the h2 below. */}
      <section className={`${styles.pricingShell} ${styles.pricingCta}`}>
        <div className={styles.pricingCtaPanel} data-reveal>
          <div>
            <p className={styles.pricingKicker}>Ready for family photos?</p>
            <h2 className={styles.pricingTitle} style={{ fontSize: 38 }}>Send the people, date, and location.</h2>
          </div>
          <Link href={INQUIRY_HREF} className={styles.pricingLink}>Send Inquiry</Link>
        </div>
        <p className={styles.pricingCopy} style={{ marginTop: 18, fontSize: 15 }}>
          Expecting? <Link href="/pricing/maternity">Maternity sessions</Link> are{" "}
          {formatCurrency(PRICING_CATALOG.maternity.price)} for {PRICING_CATALOG.maternity.durationMinutes / 60} hour,
          with your partner and immediate family included.
        </p>
      </section>
    </main>
  );
}
