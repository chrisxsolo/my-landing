import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/siteMetadata";
import type { CSSProperties } from "react";
import Link from "next/link";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import styles from "@/app/(professional)/pricing/Pricing.module.css";
import CouplesRateEstimator from "@/app/components/CouplesRateEstimator";
import ContextualTestimonials from "@/app/components/ContextualTestimonials";
import { getContextualTestimonials } from "@/lib/testimonialsData";
import { formatCurrency } from "@/lib/pricing";
import { PRICING_CATALOG, getBookingPolicyItems } from "@/lib/pricingCatalog";
import { PRICING_PHOTO_SIZES } from "@/lib/pricingPhotos";
import JsonLd from "@/app/components/JsonLd";
import { serviceEntity } from "@/lib/seo/schema";
import { couplesInquiryHref, couplesPackageInquiryHref } from "@/lib/couplesInquiry";
import {
  COUPLES_ENGAGEMENT_ANCHOR, COUPLES_PACKAGES_ANCHOR, COUPLES_PROPOSAL_PATH,
} from "@/lib/couplesRoutes";
import ProposalSection from "./ProposalSection";
import proposalStyles from "./ProposalSection.module.css";
import { getSiteSettings } from "@/lib/professionalData";
import draftPhotos from "@/app/components/public-site/photos.json";
import draftStyles from "@/app/components/public-site/couples-pricing.module.css";

// Cached/ISR: refreshed at most hourly, or immediately on admin content saves
// (POST /api/admin/revalidate).
export const revalidate = 3600;

export const metadata: Metadata = buildPageMetadata({
  title: "Bay Area Couples Photography Pricing",
  description:
    "Bay Area couples photography pricing by Chris Solorzano — engagement sessions, proposal coverage, anniversary photos, and lifestyle portraits in San Francisco and beyond.",
  path: "/pricing/couples",
});

// Package photo sizing → read by Pricing.module.css via CSS custom properties.
const mediaVars = {
  "--pricing-media-h": "580px",
  "--pricing-media-h-mobile": "400px",
  "--pricing-media-pos": "center 30%",
} as CSSProperties;
const couplesPricing = PRICING_CATALOG.couples;
const CTA_SOURCE = "couples-pricing";
const PROPOSAL_LINK_PROPS = {
  href: COUPLES_PROPOSAL_PATH,
  "data-cta-source": CTA_SOURCE,
  "data-cta-package": couplesPricing.packages.proposal.label,
} as const;

// Portrait and engagement packages. The proposal is not in this grid: it has
// its own section (ProposalSection) so it is never compared against the mini.
const packages = [
  {
    ...couplesPricing.packages.mini,
    id: "mini",
    cta: "Book a Couples Mini",
    kicker: "Mini session",
    name: "30-Minute Couples Mini Session",
    bestFor: "Quick anniversary photos, casual lifestyle portraits, and couples who want a shorter session.",
    items: ["1 location", "1 outfit", "Posing guidance throughout", "Private online gallery"],
  },
  {
    ...couplesPricing.packages["1hr"],
    id: "1hr",
    cta: "Book a Couples Session",
    kicker: "Standard",
    name: "1-Hour Couples Session",
    badge: "Most popular",
    bestFor: "The best all-around option — more variety, more posing options, and a fuller gallery.",
    items: ["1 location", "1–2 outfits", "Posing guidance throughout", "More candid, romantic, and lifestyle image variety", "Private online gallery"],
  },
  {
    ...couplesPricing.packages.signature,
    id: "signature",
    cta: "Book a Signature Session",
    kicker: "Signature",
    name: "Couples Signature Session",
    bestFor: "Couples who want more time, more creative direction, and a larger final gallery.",
    items: ["1 location", "Up to 2 outfits", "More posing variety and movement-based prompts", "Candid, romantic, and editorial-style images", "Private online gallery"],
  },
  {
    ...couplesPricing.packages.engagement,
    id: "engagement",
    cta: "Book an Engagement Session",
    kicker: "Engagement",
    name: "Engagement Session",
    bestFor: "Save-the-dates, wedding websites, announcements, and a more intentional couples session experience.",
    items: ["1–2 nearby locations", "Up to 2 outfits", "Location planning support", "Posing guidance throughout", "Private online gallery"],
  },
] as const;

const CHOOSER_ROWS = [
  { session: "30-Minute Couples Mini Session", bestFor: "Quick anniversaries, casual portraits, and couples who want a short session." },
  { session: "1-Hour Couples Session", bestFor: "The best all-around option with more variety and a fuller gallery." },
  { session: "Couples Signature Session", bestFor: "Couples who want more time, more movement, and more creative direction." },
  { session: "Engagement Session", bestFor: "Save-the-dates, wedding websites, announcements, and more intentional planning." },
  { session: "Proposal Session", bestFor: "Surprise proposals, pre-shoot coordination, and portraits afterward.", proposal: true },
] as const;

const addOns = [
  { label: couplesPricing.addOns.extraLocation.label, price: `+${formatCurrency(couplesPricing.addOns.extraLocation.price)}` },
  { label: couplesPricing.addOns.extraOutfit.label, price: `+${formatCurrency(couplesPricing.addOns.extraOutfit.price)}` },
  { label: couplesPricing.addOns.extra30Minutes.label, price: `+${formatCurrency(couplesPricing.addOns.extra30Minutes.price)}` },
  { label: couplesPricing.addOns.proofingGallery.label, price: `+${formatCurrency(couplesPricing.addOns.proofingGallery.price)}` },
  { label: couplesPricing.addOns.rushPreview.label, price: `+${formatCurrency(couplesPricing.addOns.rushPreview.price)}` },
  { label: couplesPricing.addOns.expedited.label, price: `+${formatCurrency(couplesPricing.addOns.expedited.price)}` },
  couplesPricing.addOns.advancedRetouching,
  { label: "Travel outside San Francisco",                     price: "based on distance" },
] as const;

const infoCards = [
  { heading: "Booking",      items: getBookingPolicyItems() },
  { heading: "Session flow", items: ["Guided posing throughout every session.", "Location and timing planned before shoot day.", "Proposal sessions include pre-shoot coordination."],                                                                   delay: 0.40 },
  { heading: "Travel",       items: ["San Francisco locations are included.", "Locations outside San Francisco may include a travel fee based on distance."],                                                                                         delay: 0.52 },
] as const;

export default async function CouplesPricingPage() {
  const [testimonials, settings] = await Promise.all([getContextualTestimonials({ category: "couples" }, 2), getSiteSettings()]);
  const heroImage = settings.pricing_couples_standard_image || draftPhotos.couplesPricing.src;

  return (
    <main className={`${styles.pricingModern} ${draftStyles.page}`} style={mediaVars}>
      <JsonLd data={serviceEntity({
        name: "Couples Photography",
        description: String(metadata.description),
        path: "/pricing/couples",
        serviceType: "Couples photography",
        offers: Object.values(couplesPricing.packages).map((pkg) => ({
          name: pkg.label, price: pkg.price, description: pkg.durationLabel,
        })),
      })} />

      <section className={styles.pricingHeroDark}>
        {heroImage && (
          <div className={styles.pricingHeroPhoto} aria-hidden="true">
            <OptimizedPhoto
              src={heroImage}
              alt=""
              sizes={PRICING_PHOTO_SIZES.hero}
              priority
              quality={90}
            />
          </div>
        )}
        <div className={styles.pricingShell}>
          <p className={styles.pricingKicker}>Couples photography</p>
          <h1 className={styles.pricingTitle}>Couples photos that actually feel like you</h1>
          <p className={styles.pricingCopy}>
            Bay Area couples photography for anniversaries, engagements, proposals, and lifestyle sessions. I&rsquo;ll guide the posing so everything feels natural, relaxed, and easy from start to finish.
          </p>
          <div className={styles.pricingHeroDarkFooter}>
            <div className={styles.pricingHeroPriceBlock}>
              <span className={styles.pricingHeroPriceLabel}>starting at</span>
              <span className={styles.pricingHeroPriceBig}>{formatCurrency(couplesPricing.packages.mini.price)}</span>
            </div>
            <span className={styles.pricingHeroDivider} aria-hidden="true" />
            <div className={styles.pricingChipRow} style={{ marginTop: 0 }}>
              <span className={styles.pricingChip}>Starting at {formatCurrency(couplesPricing.packages.mini.price)}</span>
              <span className={styles.pricingChip}>{couplesPricing.packages.mini.minimumImages}+ edited images</span>
              <span className={styles.pricingChip}>Guided posing</span>
              <span className={styles.pricingChip}>{PRICING_CATALOG.standardTurnaroundDays / 7}-week turnaround</span>
            </div>
            <Link href={couplesInquiryHref(CTA_SOURCE)} className={styles.pricingLink}>Book a Couples Session</Link>
          </div>
          <p className={styles.pricingHeroFineprint}>
            Starting at {formatCurrency(couplesPricing.packages.mini.price)} for a {couplesPricing.packages.mini.durationLabel.toLowerCase()}.
          </p>
        </div>
      </section>

      <section className={`${styles.pricingShell} ${draftStyles.bookingDetails}`} aria-label="Booking details">
        {infoCards.map(({ heading, items }) => (
          <details key={heading}>
            <summary>{heading}<span aria-hidden="true">⌄</span></summary>
            <div>{items.map((item) => <p key={item}>{item}</p>)}</div>
          </details>
        ))}
      </section>

      <section className={`${styles.pricingShell} ${styles.couplesIntro}`}>
        <h2 className={styles.couplesIntroHeading}>Couples Photography</h2>
        <p className={styles.couplesIntroCopy}>
          Whether you&apos;re celebrating an anniversary, looking for romantic lifestyle portraits around San Francisco, planning engagement photos for your save-the-dates, or setting up a surprise proposal, I offer couples photography sessions designed around your timeline and vision. All sessions take place in real Bay Area locations — parks, waterfront spots, urban neighborhoods, and beyond. Every package includes guided posing so you&apos;re never standing there guessing what to do with your hands.
        </p>
        <p className={styles.couplesIntroCopy} style={{ marginTop: 14 }}>
          I usually recommend scheduling closer to sunset when possible for the best lighting, but timing can depend on the location and overall session plan.
        </p>
      </section>

      <section id={COUPLES_PACKAGES_ANCHOR} style={{ scrollMarginTop: 96 }} className={`${styles.pricingShell} ${styles.couplesGrid} ${proposalStyles.packageGrid}`} aria-label="Couples session packages">
        {packages.map((pkg) => {
          const { id, cta, kicker, name, price, bestFor, items, durationLabel, minimumImages } = pkg;
          const badge = "badge" in pkg ? pkg.badge : undefined;
          return (
          <div
            key={name}
            id={id === "engagement" ? COUPLES_ENGAGEMENT_ANCHOR : undefined}
            style={{ scrollMarginTop: 96 }}
            className={`${styles.couplesCard}${badge ? ` ${styles.couplesCardFeatured}` : ""}`}
          >
            {badge && <span className={styles.couplesCardBadge}>{badge}</span>}
            <div className={styles.couplesCardHeader}>
              <p className={styles.pricingKicker} style={{ marginBottom: 8 }}>{kicker}</p>
              <h3 className={styles.couplesCardName}>{name}</h3>
              <p className={styles.couplesCardPrice}>{formatCurrency(price)}</p>
            </div>
            <p className={styles.couplesCardBestFor}><strong>Best for:</strong> {bestFor}</p>
            <ul className={styles.couplesCardList}>
              <li>{durationLabel}</li>
              {items.map((item) => <li key={item}>{item}</li>)}
              <li>Minimum {minimumImages} professionally edited images</li>
              <li>Standard {PRICING_CATALOG.standardTurnaroundDays / 7}-week turnaround</li>
            </ul>
            {id === "mini" && (
              <p className={proposalStyles.miniNote}>
                <strong>Planning a surprise proposal?</strong>
                The mini is for portraits. It doesn&rsquo;t include surprise proposal coverage.
                <br />
                <Link {...PROPOSAL_LINK_PROPS}>See the proposal package</Link>
              </p>
            )}
            <div className={styles.couplesCardCta}>
              <Link href={couplesPackageInquiryHref(id, CTA_SOURCE)} className={`${styles.pricingLink} ${styles.couplesCardLink}`}>{cta}</Link>
            </div>
          </div>
          );
        })}
      </section>

      <ProposalSection />

      <section className={`${styles.pricingShell} ${styles.couplesChooser}`} aria-label="Which couples session should I book?">
        <h2 className={styles.couplesChooserHeading}>Which couples session should I book?</h2>
        <div className={styles.couplesChooserTable}>
          {CHOOSER_ROWS.map((row) => (
            <div key={row.session} className={styles.couplesChooserRow}>
              <span className={styles.couplesChooserSession}>
                {"proposal" in row
                  ? <Link {...PROPOSAL_LINK_PROPS} className={proposalStyles.chooserLink}>{row.session}</Link>
                  : row.session}
              </span>
              <span className={styles.couplesChooserBest}>{row.bestFor}</span>
            </div>
          ))}
        </div>
      </section>

      <section className={`${styles.pricingShell} ${styles.couplesFeel}`} aria-label="What the session feels like">
        <h2 className={styles.couplesFeelHeading}>What the session feels like</h2>
        <div className={styles.couplesFeelGrid}>
          {[
            ["No awkward posing", "I’ll guide you through natural prompts and simple direction so you’re never standing around wondering what to do."],
            ["Real locations", "We’ll choose a Bay Area spot that fits your vibe, from city architecture to beach sunsets to quiet park trails."],
              ["Easy from start to finish", `Once the date is confirmed, I’ll send the invoice and contract, help with planning, and deliver your final gallery within ${PRICING_CATALOG.standardTurnaroundDays / 7} weeks.`],
          ].map(([title, copy]) => (
            <div key={title} className={styles.couplesFeelCard}>
              <h3>{title}</h3>
              <p>{copy}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="add-ons" style={{ scrollMarginTop: 96 }} className={`${styles.pricingShell} ${styles.couplesAddonsSection}`}>
        <p className={styles.pricingKicker}>Add-ons</p>
        <h2 className={styles.couplesAddonsHeading}>Customize your session</h2>
        <div className={styles.couplesAddonsGrid}>
          {addOns.map((addOn) => (
            <div key={addOn.label} className={styles.pricingRow}>
              <span>{addOn.label}</span><span>{"price" in addOn ? addOn.price : addOn.displayPrice}</span>
            </div>
          ))}
        </div>
      </section>

      <section className={styles.pricingShell} style={{ paddingTop: 0, paddingBottom: 64 }}>
        <CouplesRateEstimator />
      </section>

      <ContextualTestimonials
        testimonials={testimonials}
        heading="Couples who booked a session"
        subheading="Real Bay Area couples on what the experience was like."
      />

      <section className={`${styles.pricingShell} ${styles.pricingCta}`}>
        <div className={styles.pricingCtaPanel}>
          <div>
            <p className={styles.pricingKicker}>Ready for couples photos?</p>
            <h2 className={styles.pricingTitle} style={{ fontSize: 38 }}>Ready for couples photos?</h2>
            <p className={styles.couplesCtaCopy}>
              Send your preferred date, location idea, and session type. I&rsquo;ll confirm availability and send the invoice and contract once everything is set.
            </p>
          </div>
          <Link href={couplesInquiryHref(CTA_SOURCE)} className={styles.pricingLink}>Book a Couples Session</Link>
        </div>
      </section>
    </main>
  );
}
