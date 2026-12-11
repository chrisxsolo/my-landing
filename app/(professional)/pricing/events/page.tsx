// ─────────────────────────────────────────────────────────────────────────────
// EVENT PRICING PAGE  →  soloxsnaps.com/pricing/events
// ─────────────────────────────────────────────────────────────────────────────
// WHAT'S ON THIS PAGE (top to bottom):
//   1. Header      — portrait, current rate, and session choices
//   2. Details     — Booking / Coverage flow / Travel
//   3. Package     — Small Event (text left, photo right)
//   4. Package     — Half-Day / Full-Day (photo left, text right)
//   5. CTA strip   — "Ready to book?" at the bottom
//
// ─────────────────────────────────────────────────────────────────────────────

import { BookingDetails, ServiceHeader } from "../ServiceHeader";
import { pricingInquiryHref } from "@/lib/serviceRegistry";
import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import Link from "next/link";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import { getEventPricingPhotos, PRICING_PHOTO_SIZES } from "@/lib/pricingPhotos";
import { getPortfolioData, getSiteSettings } from "@/lib/professionalData";
import type { CSSProperties } from "react";
import styles from "@/app/(professional)/pricing/Pricing.module.css";
import { formatCurrency } from "@/lib/pricing";
import { PRICING_CATALOG, getBookingPolicyItems } from "@/lib/pricingCatalog";
import JsonLd from "@/app/components/JsonLd";
import { serviceEntity } from "@/lib/seo/schema";

// Cached/ISR: refreshed at most hourly, or immediately on admin content saves
// (POST /api/admin/revalidate).
export const revalidate = 3600;

const INQUIRY_HREF = pricingInquiryHref("events");

export const metadata: Metadata = buildPageMetadata({
  title: "Bay Area Event Photography Pricing",
  description: `Event photography in San Francisco and the Bay Area from ${formatCurrency(PRICING_CATALOG.events.smallEvent.hourlyRate)}/hour with a ${PRICING_CATALOG.events.smallEvent.minimumHours}-hour minimum: candid coverage for reunions, mixers, corporate events, and private celebrations, plus half-day and full-day rates.`,
  path: "/pricing/events",
});

// Package photo sizing → read by Pricing.module.css via CSS custom properties.
const mediaVars = {
  "--pricing-media-h": "580px",
  "--pricing-media-h-mobile": "400px",
  "--pricing-media-pos": "center center",
} as CSSProperties;
const eventPricing = PRICING_CATALOG.events;

// ── ADD-ONS LIST ──────────────────────────────────────────────────────────────
const addOns = [
  eventPricing.addOns.secondShooter,
  eventPricing.addOns.expedited,
  eventPricing.addOns.travel,
];

// ── HALF-DAY / FULL-DAY RATES ─────────────────────────────────────────────────
const largeEventRates = [
  { label: `Half-Day (up to ${eventPricing.largeEvent.halfDayHours} hrs)`, price: formatCurrency(eventPricing.largeEvent.halfDayPrice) },
  { label: "Full-Day", price: `Starting at ${formatCurrency(eventPricing.largeEvent.fullDayStartingPrice)}` },
];

// ── MEDIUM EVENT RATE TABLE ───────────────────────────────────────────────────
const mediumRates = eventPricing.mediumEvent.exampleHours.map((hours) => ({
  hours: `${hours} hours`,
  price: formatCurrency(hours * eventPricing.mediumEvent.hourlyRate),
}));

// ── INFO CARDS ────────────────────────────────────────────────────────────────
const infoCards = [
  {
    heading: "Booking",
    items: getBookingPolicyItems(),
  },
  {
    heading: "Coverage flow",
    items: [
      "Candid coverage throughout the event.",
      "Group photos and key moments captured.",
      "Edited high-resolution gallery delivered privately.",
    ],
  },
  {
    heading: "Travel",
    items: [
      "Included within San Francisco.",
      `Outside San Francisco: ${eventPricing.addOns.travel.displayPrice}.`,
      "Overnight or out-of-region events: custom quote for lodging and logistics.",
    ],
  },
];

export default async function EventPricingPage() {
  const [{ images }, siteSettings] = await Promise.all([getPortfolioData(), getSiteSettings()]);
  const { primaryImage, secondaryImage } = getEventPricingPhotos(images, siteSettings);

  return (
    <main className={styles.pricingModern} style={mediaVars}>
      <JsonLd data={serviceEntity({
        name: "Event Photography",
        description: String(metadata.description),
        path: "/pricing/events",
        serviceType: "Event photography",
        offers: [
          { name: "Small event coverage", price: eventPricing.smallEvent.hourlyRate, unitText: "hour", description: `${eventPricing.smallEvent.minimumHours}-hour minimum` },
          { name: "Half-day coverage", price: eventPricing.largeEvent.halfDayPrice, description: `Up to ${eventPricing.largeEvent.halfDayHours} hours` },
        ],
      })} />

      <ServiceHeader
        title="Event photography pricing"
        image={primaryImage}
        imageAlt={images.find((photo) => photo.image_url === primaryImage)?.alt || "Event photograph by SoloXSnaps"}
        description="Candid event photography for reunions, mixers, corporate events, school gatherings, and private celebrations — with edited galleries and a smooth delivery."
        priceLabel="Small events"
        price={eventPricing.smallEvent.hourlyRate}
        priceDetail={`per hour · ${eventPricing.smallEvent.minimumHours}-hour minimum`}
        options={[
          { href: "#small-events", label: "Small event coverage", detail: "Candid and posed photos for smaller gatherings" },
          { href: "#medium-events", label: "Medium event coverage", detail: `${formatCurrency(eventPricing.mediumEvent.hourlyRate)} per hour · ${eventPricing.mediumEvent.minimumHours}-hour minimum` },
          { href: "#large-events", label: "Half-day and full-day coverage", detail: `Half-day ${formatCurrency(eventPricing.largeEvent.halfDayPrice)} · Full-day from ${formatCurrency(eventPricing.largeEvent.fullDayStartingPrice)}` },
        ]}
        bookingHref={INQUIRY_HREF}
        bookingLabel="Send an Event Inquiry"
      />
      <BookingDetails items={infoCards} />

      {/* ── SMALL EVENT PACKAGE ─────────────────────────────────────────────── */}
      <section className={`${styles.pricingShell} ${styles.pricingPackage}`}>
        <div id="small-events" className={styles.pricingPackageContent} data-reveal>
          <p className={styles.pricingKicker}>Smaller gatherings</p>
          <h2>Small Event Coverage</h2>
          <p className={styles.pricingCopy}>
            Ideal for intimate events where you want candid moments captured without a large production crew.
          </p>

          <ul>
            {[
              "Candid coverage throughout",
              "Group photos included",
              "Edited high-resolution gallery",
              "Private online delivery",
              eventPricing.smallEvent.turnaroundLabel,
            ].map((item) => <li key={item}>{item}</li>)}
          </ul>

          <div className={styles.pricingAddons}>
            <p className={styles.pricingKicker}>Add-ons</p>
            {addOns.map(({ label, displayPrice }) => (
              <div key={label} className={styles.pricingRow}>
                <span>{label}</span><span>{displayPrice}</span>
              </div>
            ))}
          </div>

          <div className={styles.pricingInvestment}>
            <div>
              <p className={styles.pricingKicker}>Investment</p>
              <p className={styles.pricingPrice}>{formatCurrency(eventPricing.smallEvent.hourlyRate)}</p>
              <p className={styles.pricingMeta}>per hour · {eventPricing.smallEvent.minimumHours}-hour minimum</p>
            </div>
            <Link href={INQUIRY_HREF} className={styles.pricingLink}>Send Inquiry</Link>
          </div>
        </div>

        {primaryImage && (
          <div className={styles.pricingPackageMedia} data-reveal>
            <OptimizedPhoto
              src={primaryImage}
              alt="Event photography by soloxsnaps"
              sizes={PRICING_PHOTO_SIZES.package}
              loading="eager"
            />
          </div>
        )}
      </section>

      {/* ── HALF-DAY / FULL-DAY PACKAGE ─────────────────────────────────────── */}
      <section className={`${styles.pricingShell} ${styles.pricingPackage}`} data-reverse="true">
        {secondaryImage && (
          <div className={styles.pricingPackageMedia} data-reveal>
            <OptimizedPhoto
              src={secondaryImage}
              alt="Full event coverage by soloxsnaps"
              sizes={PRICING_PHOTO_SIZES.secondary}
              loading="eager"
            />
          </div>
        )}

        <div id="large-events" className={styles.pricingPackageContent} data-reveal>
          <p className={styles.pricingKicker}>Larger events</p>
          <h2>Half-Day &amp; Full-Day Coverage</h2>
          <p className={styles.pricingCopy}>
            For medium and large events that need sustained coverage, multiple locations, or a second shooter.
          </p>

          {/* Medium event hourly examples */}
          <p id="medium-events" className={styles.pricingKicker} style={{ marginBottom: 8 }}>
            Medium event examples ({formatCurrency(eventPricing.mediumEvent.hourlyRate)}/hr · {eventPricing.mediumEvent.minimumHours}-hr min)
          </p>
          <div className={styles.pricingGroupTable}>
            {mediumRates.map(({ hours, price }) => (
              <div key={hours} className={styles.pricingRow}>
                <span>{hours}</span><span>{price}</span>
              </div>
            ))}
          </div>

          {/* Flat rates */}
          <div className={styles.pricingAddons} style={{ marginTop: 24 }}>
            <p className={styles.pricingKicker}>Flat rates</p>
            {largeEventRates.map(({ label, price }) => (
              <div key={label} className={styles.pricingRow}>
                <span>{label}</span><span>{price}</span>
              </div>
            ))}
          </div>

          <p className={styles.pricingNote}>
            Full-day pricing depends on complexity, number of locations, assistant requirements, and delivery timeline.
          </p>

          <div className={styles.pricingInvestment}>
            <Link href={INQUIRY_HREF} className={styles.pricingLink}>Get a custom quote</Link>
          </div>
        </div>
      </section>

      {/* ── BOTTOM CTA STRIP ────────────────────────────────────────────────── */}
      <section className={`${styles.pricingShell} ${styles.pricingCta}`}>
        <div className={styles.pricingCtaPanel} data-reveal>
          <div>
            <p className={styles.pricingKicker}>Ready to book?</p>
            <h2 className={styles.pricingTitle} style={{ fontSize: 38 }}>Send the date, location, and event type.</h2>
          </div>
          <Link href={INQUIRY_HREF} className={styles.pricingLink}>Send Inquiry</Link>
        </div>
      </section>
    </main>
  );
}
