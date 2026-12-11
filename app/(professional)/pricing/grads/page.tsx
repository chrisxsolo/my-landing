// ─────────────────────────────────────────────────────────────────────────────
// GRAD PRICING PAGE  →  soloxsnaps.com/pricing/grads
// ─────────────────────────────────────────────────────────────────────────────
// WHAT'S ON THIS PAGE (top to bottom):
//   1. Header      — portrait, current rate, and session choices
//   2. Details     — Booking / Session flow / Travel
//   3. Package     — Graduation Package (text left, photo right)
//   4. Package     — Group Grad Package (photo left, text right)
//   5. CTA strip   — "Ready for grad photos?" at the bottom
//
// TO CHANGE THE PHOTO SIZES: edit the `mediaVars` object below
//   → --pricing-media-h         desktop photo height
//   → --pricing-media-h-mobile  mobile photo height
//   → --pricing-media-pos       which part of the photo shows (object-position)
//
// ─────────────────────────────────────────────────────────────────────────────

import { BookingDetails, ServiceHeader } from "../ServiceHeader";
import { pricingInquiryHref } from "@/lib/serviceRegistry";
import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import type { CSSProperties } from "react";
import Link from "next/link";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import { getPortfolioData, getSiteSettings } from "@/lib/professionalData";
import { getGradPricingPhotos, PRICING_PHOTO_SIZES } from "@/lib/pricingPhotos";
import styles from "@/app/(professional)/pricing/Pricing.module.css";
import GraduationRateEstimator from "@/app/components/GraduationRateEstimator";
import ContextualTestimonials from "@/app/components/ContextualTestimonials";
import { getContextualTestimonials } from "@/lib/testimonialsData";
import { formatCurrency } from "@/lib/pricing";
import { BOOKING_POLICY, PRICING_CATALOG, getBookingPolicyItems, graduationGroupTiers } from "@/lib/pricingCatalog";
import JsonLd from "@/app/components/JsonLd";
import { serviceEntity } from "@/lib/seo/schema";

// Cached/ISR: refreshed at most hourly, or immediately on admin content saves
// (POST /api/admin/revalidate).
export const revalidate = 3600;

const INQUIRY_HREF = pricingInquiryHref("grads");

// ── SEO metadata (tab title + Google description) ────────────────────────────
export const metadata: Metadata = buildPageMetadata({
  title: "Bay Area Graduation Photography Pricing",
  description: `Graduation photo pricing: a ${PRICING_CATALOG.graduation.packages.mini.durationMinutes}-minute mini from $${PRICING_CATALOG.graduation.packages.mini.price}, a 1-hour session at $${PRICING_CATALOG.graduation.packages.standard.price} with ${PRICING_CATALOG.graduation.standardMinimumImages}+ edited images, group rates from $${PRICING_CATALOG.graduation.groupRatesPerPerson[2]} to $${PRICING_CATALOG.graduation.groupRatesPerPerson[8]} per graduate for groups of 6-8, travel fees listed up front.`,
  path: "/pricing/grads",
});

// ── PACKAGE PHOTO SIZING ─────────────────────────────────────────────────────
// Read by Pricing.module.css (.pricingPackageMedia) via CSS custom properties.
//   --pricing-media-h        → desktop package photo height
//   --pricing-media-h-mobile → mobile photo height
//   --pricing-media-pos      → "center top" keeps faces in frame on portrait crops
const mediaVars = {
  "--pricing-media-h": "620px",
  "--pricing-media-h-mobile": "420px",
  "--pricing-media-pos": "center top",
} as CSSProperties;
const graduationPricing = PRICING_CATALOG.graduation;
const { mini, standard } = graduationPricing.packages;
const { groupMaxPeople } = graduationPricing.headcountRules;

// ── INDIVIDUAL PACKAGES ───────────────────────────────────────────────────────
// Two real packages at their own prices: the mini is not half the hour, and
// the hour is not an hourly rate. Both come from the catalog.
const individualPackages = [
  { kicker: "Mini", label: mini.label, price: mini.price, meta: `${mini.durationMinutes} minutes · one graduate` },
  { kicker: "Standard", label: standard.label, price: standard.price, meta: `${standard.durationMinutes} minutes` },
];

// ── ADD-ONS LIST ──────────────────────────────────────────────────────────────
// Shown below the Graduation Package bullet list.
// To add/remove items: edit this array. Format: { label, price }
const addOns = [
  { ...graduationPricing.addOns.extraOutfit, priceLabel: formatCurrency(graduationPricing.addOns.extraOutfit.price) },
  { ...graduationPricing.addOns.secondLocation, priceLabel: formatCurrency(graduationPricing.addOns.secondLocation.price) },
  { ...graduationPricing.addOns.expedited, priceLabel: formatCurrency(graduationPricing.addOns.expedited.price) },
  { ...graduationPricing.addOns.champagne, priceLabel: formatCurrency(graduationPricing.addOns.champagne.price) },
  { ...graduationPricing.addOns.extra30Minutes, priceLabel: `${formatCurrency(graduationPricing.addOns.extra30Minutes.price)} / 30 min` },
];

// ── GROUP PRICING TABLE ───────────────────────────────────────────────────────
// Shown in the Group Grad Package section. PER GRADUATE, derived from the
// catalog: equal consecutive rates collapse into one row ("6-8 people").
// To change prices: edit groupRatesPerPerson in lib/pricingCatalog.ts.
const groupPricing = graduationGroupTiers().map((tier) => ({ people: tier.label, price: tier.ratePerPerson }));

// ── INFO CARDS (Booking / Session flow / Travel) ─────────────────────────────
// Details shown between the header and the packages.
// To edit text: change heading or items strings.
const infoCards = [
  {
    heading: "Booking",
    items: getBookingPolicyItems(),
  },
  {
    heading: "Session flow",
    items: [`${mini.durationMinutes}-minute mini or 1-hour session for one graduate.`, "Campus route planned around light.", "Groups book per person, with time to match."],
  },
  {
    heading: "Travel",
    items: ["San Francisco locations are included.", "Locations outside San Francisco may include a travel fee based on distance."],
  },
];

export default async function GradPricingPage() {
  // ── PORTFOLIO IMAGES ────────────────────────────────────────────────────────
  // Images come from Supabase. The page falls back through options until it finds one.
  // To set a specific image: go to Supabase → Table Editor → site_settings
  //   and set pricing_grad_standard_image or pricing_grad_group_image to a photo URL.
  const [{ images }, siteSettings, testimonials] = await Promise.all([
    getPortfolioData(),
    getSiteSettings(),
    getContextualTestimonials({ category: "grads" }, 2),
  ]);
  const { packageImage, groupImage, heroImage } = getGradPricingPhotos(images, siteSettings);

  return (
    <main className={styles.pricingModern} style={mediaVars}>
      <JsonLd data={serviceEntity({
        name: "Graduation Photography",
        description: String(metadata.description),
        path: "/pricing/grads",
        serviceType: "Graduation photography",
        offers: [
          { name: mini.label, price: mini.price, description: mini.durationLabel },
          { name: standard.label, price: standard.price, description: standard.durationLabel },
        ],
      })} />

      <ServiceHeader
        title="Graduation session pricing"
        image={heroImage}
        imageAlt={images.find((photo) => photo.image_url === heroImage)?.alt || "Graduation portrait by SoloXSnaps"}
        description="Campus portraits with clean direction, efficient pacing, and enough room for personality, friend groups, and the little details."
        price={mini.price}
        priceDetail={`${mini.durationMinutes}-min mini`}
        options={[
          { href: "#individual", label: "Individual graduation portraits", detail: individualPackages.map((pkg) => `${pkg.kicker} ${formatCurrency(pkg.price)}`).join(" · ") },
          { href: "#group", label: "Group graduation portraits", detail: "Rates per graduate, based on group size" },
        ]}
        bookingHref={INQUIRY_HREF}
        bookingLabel="Book a Session"
      />
      <BookingDetails items={infoCards} />

      {/* ── GRADUATION PACKAGE ────────────────────────────────────────────────
           Text on the left, photo on the right.
           To change included items: edit the array in the ul below.
           To change the prices: edit graduation.packages in lib/pricingCatalog.ts.
           packageImage comes from Supabase (see image logic above). */}
      <section className={`${styles.pricingShell} ${styles.pricingPackage}`}>
        <div id="individual" className={styles.pricingPackageContent} data-reveal>
          <p className={styles.pricingKicker}>Individual sessions</p>
          <h2>Graduation Packages</h2>
          <p className={styles.pricingCopy}>
            Two lengths for one graduate: a {mini.durationMinutes}-minute mini for the cap-and-gown essentials, or a full hour for a cohesive, elevated gallery without feeling rushed or over-posed.
          </p>

          {/* What's included list — add/remove items here */}
          <ul>
            {[
              `${mini.durationMinutes} or ${standard.durationMinutes} minutes on campus, your choice`,
              "Professionally guided posing and direction throughout",
              "One curated outfit look",
              "Multiple on-campus location selections",
              "Private online gallery",
              `${graduationPricing.standardMinimumImages}+ professionally edited images`,
              `Up to ${PRICING_CATALOG.standardTurnaroundDays / 7}-week standard turnaround`,
            ].map((item) => <li key={item}>{item}</li>)}
          </ul>

          {/* Add-ons list — defined in the addOns array at the top of the file */}
          <div className={styles.pricingAddons}>
            <p className={styles.pricingKicker}>Add-ons</p>
            {addOns.map(({ label, priceLabel }) => (
              <div key={label} className={styles.pricingRow}>
                <span>{label}</span><span>{priceLabel}</span>
              </div>
            ))}
          </div>

          {/* Investment block — one column per package, prices from the catalog */}
          <div className={styles.pricingInvestment}>
            <div className={styles.pricingInvestmentOptions}>
              {individualPackages.map(({ kicker, label, price, meta }) => (
                <div key={label} className={styles.pricingInvestmentOption}>
                  <p className={styles.pricingKicker}>{kicker}</p>
                  <p className={styles.pricingPrice}>{formatCurrency(price)}</p>
                  <p className={styles.pricingMeta}>{label} · {meta}</p>
                </div>
              ))}
            </div>
            <Link href={INQUIRY_HREF} className={styles.pricingLink}>Book This Session</Link>
          </div>
        </div>

        {/* Package photo — set via Supabase site_settings.pricing_grad_standard_image */}
        {packageImage && (
          <div className={styles.pricingPackageMedia} data-reveal>
            <OptimizedPhoto
              src={packageImage}
              alt="Graduation portrait by soloxsnaps"
              sizes={PRICING_PHOTO_SIZES.package}
              loading="eager"
              objectPosition="center top"
            />
          </div>
        )}
      </section>

      {/* ── GROUP GRAD PACKAGE ────────────────────────────────────────────────
           data-reverse="true" = photo on LEFT, text on RIGHT.
           Group pricing table is defined in the groupPricing array above.
           groupImage comes from Supabase (see image logic above). */}
      <section className={`${styles.pricingShell} ${styles.pricingPackage}`} data-reverse="true">
        {/* Group photo — set via Supabase site_settings.pricing_grad_group_image */}
        {groupImage && (
          <div className={styles.pricingPackageMedia} data-reveal>
            <OptimizedPhoto
              src={groupImage}
              alt="Group graduation portraits by soloxsnaps"
              sizes={PRICING_PHOTO_SIZES.secondary}
              loading="eager"
              objectPosition="center top"
            />
          </div>
        )}

        <div id="group" className={styles.pricingPackageContent} data-reveal>
          <p className={styles.pricingKicker}>Group sessions</p>
          <h2>Group Grad Package</h2>
          <p className={styles.pricingCopy}>
            Built for friends who want individual portraits and celebratory group photos in one organized session.
          </p>

          {/* What's included — add/remove items here */}
          <ul>
            {[
              "Individual portraits for each graduate",
              "Multiple group photo combinations",
              "Professionally guided posing and direction",
              "Strategic on-campus location planning",
              "Private online gallery delivery",
              `${graduationPricing.groupMinimumImagesPerPerson}+ professionally edited images per person`,
            ].map((item) => <li key={item}>{item}</li>)}
          </ul>

          {/* Group pricing table — per graduate, from graduationGroupTiers() */}
          <p className={styles.pricingKicker} style={{ marginTop: 28 }}>Rates per graduate</p>
          <div className={styles.pricingGroupTable} style={{ marginTop: 10 }}>
            {groupPricing.map(({ people, price }) => (
              <div key={people} className={styles.pricingRow}>
                <span>{people}</span><span>{formatCurrency(price)} per person</span>
              </div>
            ))}
            <div className={styles.pricingRow}>
              <span>{groupMaxPeople + 1} or more</span><span>Custom quote</span>
            </div>
          </div>

          {/* Small note below the group table — edit text here */}
          <p className={styles.pricingNote}>
            Sessions with {graduationPricing.durationRules.groupMinimumSize} or more graduates require at least{" "}
            {graduationPricing.durationRules.groupMinimumMinutes} minutes to maintain quality and flow; that time is included in the per-person rate, and each extra 30 minutes adds {formatCurrency(graduationPricing.addOns.extra30Minutes.price)} to the group total. The {mini.durationMinutes}-minute mini is for one graduate only.
          </p>

          <div className={styles.pricingInvestment}>
            <Link href={INQUIRY_HREF} className={styles.pricingLink}>Book a Group Session</Link>
          </div>
        </div>
      </section>

      {/* ── GRADUATION RATE ESTIMATOR ─────────────────────────────────────────
           Client-side interactive estimate tool.
           Pricing logic lives in lib/pricing.ts — update rates there.
           Component lives in app/components/GraduationRateEstimator.tsx */}
      <section id="estimate" className={styles.pricingShell} style={{ paddingTop: 0, paddingBottom: 64 }}>
        <GraduationRateEstimator />
        <p className={styles.pricingCopy}>
          Graduating at Cal? <Link prefetch={false} href="/grads/uc-berkeley" style={{ textDecoration: "underline", textUnderlineOffset: 4 }}>See UC Berkeley grad photos</Link> and compare what fits into a mini or full session on campus.
        </p>
      </section>

      {/* ── MICRO TRUST CHECKLIST ─────────────────────────────────────────────────
           Subtle trust reinforcement just before the final CTA. */}
      <section className={styles.pricingShell} style={{ paddingTop: 0, paddingBottom: 56 }}>
        <div style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "12px 32px",
          justifyContent: "center",
          padding: "22px 28px",
          border: "1px solid rgba(18,24,22,0.08)",
          borderRadius: 12,
          background: "rgba(247,250,248,0.9)",
        }}>
          {[
            "Guided posing — no awkward standing around",
            "Fast communication, clear next steps",
            "Private online gallery delivery",
            "Bay Area campus expertise",
            `${BOOKING_POLICY.retainerPercent}% ${BOOKING_POLICY.retainerRefundability} retainer to reserve your session`,
          ].map((item) => (
            <span key={item} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: "#4b5a55" }}>
              <span style={{ color: "#4f6d67", fontWeight: 700 }}>✓</span>
              {item}
            </span>
          ))}
        </div>
      </section>

      <ContextualTestimonials
        testimonials={testimonials}
        heading="Grads who booked a session"
        subheading="Recent graduates on what their campus session was like."
      />

      {/* ── BOTTOM CTA STRIP ──────────────────────────────────────────────────
           The panel at the very bottom before the footer.
           To change the heading text: edit the h2 below.
           style={{ fontSize: 38 }} overrides the default 58px title size. */}
      <section className={`${styles.pricingShell} ${styles.pricingCta}`}>
        <div className={styles.pricingCtaPanel} data-reveal>
          <div>
            <p className={styles.pricingKicker}>Ready for grad photos?</p>
            <h2 className={styles.pricingTitle} style={{ fontSize: 38 }}>Send the date and campus.</h2>
            <p className={styles.pricingCopy} style={{ marginTop: 10 }}>
              Still planning? The{" "}
              <Link href="/grad-guide" style={{ color: "#3d6b5e", fontWeight: 700 }}>graduation photo guide</Link>{" "}
              covers outfits, posing, prep, and the best campus spots.
            </p>
          </div>
          <Link href={INQUIRY_HREF} className={styles.pricingLink}>Send Inquiry</Link>
        </div>
      </section>
    </main>
  );
}
