// "Choose your next step" on /portfolio/couples: one card per couples path.
// Each card links to that path's section of the pricing page and to the inquiry
// form with its exact session type preselected. Prices and lengths come from
// PRICING_CATALOG; the proposal card never borrows the portrait packages' rates.

import Link from "next/link";
import { formatCurrency } from "@/lib/pricing";
import { PRICING_CATALOG } from "@/lib/pricingCatalog";
import {
  couplesInquiryHref, couplesPackageInquiryHref, PROPOSAL_DURATION_LABEL, type CouplesCtaSource,
} from "@/lib/couplesInquiry";
import {
  COUPLES_ENGAGEMENT_PATH, COUPLES_PACKAGES_PATH, COUPLES_PROPOSAL_PATH,
} from "@/lib/couplesRoutes";
import page from "./CouplesPortfolio.module.css";
import styles from "./CouplesNextSteps.module.css";

const SOURCE: CouplesCtaSource = "couples-portfolio";
const { mini, "1hr": hour, signature, engagement, proposal } = PRICING_CATALOG.couples.packages;
const portraitFrom = Math.min(mini.price, hour.price, signature.price);

const STEPS = [
  {
    title: "Couples portraits",
    price: `From ${formatCurrency(portraitFrom)}`,
    detail: `${mini.durationMinutes} to ${signature.durationMinutes} minutes`,
    text: "Anniversaries, date-night photos, or just because. Three session lengths to pick from.",
    ratesHref: COUPLES_PACKAGES_PATH,
    ratesLabel: "See couples rates",
    packageLabel: null,
    inquiryHref: couplesInquiryHref(SOURCE),
    inquiryLabel: "Ask about a couples session",
  },
  {
    title: "Engagement photos",
    price: formatCurrency(engagement.price),
    detail: `${engagement.durationMinutes} minutes · ${engagement.minimumImages}+ edited images`,
    text: "For save-the-dates, wedding websites, and announcements, with help planning the location.",
    ratesHref: COUPLES_ENGAGEMENT_PATH,
    ratesLabel: "See the engagement session",
    packageLabel: engagement.label,
    inquiryHref: couplesPackageInquiryHref("engagement", SOURCE),
    inquiryLabel: "Ask about engagement photos",
  },
  {
    title: "Surprise proposals",
    price: `${formatCurrency(proposal.price)} base`,
    detail: `${PROPOSAL_DURATION_LABEL} · travel by location`,
    text: "Planning beforehand, coverage of the moment, and portraits together right after.",
    ratesHref: COUPLES_PROPOSAL_PATH,
    ratesLabel: "See the proposal package",
    packageLabel: proposal.label,
    inquiryHref: couplesPackageInquiryHref("proposal", SOURCE),
    inquiryLabel: "Plan a surprise proposal",
  },
];

export default function CouplesNextSteps() {
  return (
    <section className={page.section} aria-labelledby="couples-next-steps">
      <div className={page.sectionHead}>
        <p className={page.kicker}>Your next step</p>
        <h2 id="couples-next-steps" className={page.heading}>What are you planning?</h2>
      </div>
      <ul className={styles.grid}>
        {STEPS.map((step) => (
          <li key={step.title} className={styles.card}>
            <h3 className={styles.title}>{step.title}</h3>
            <p className={styles.price}>{step.price}</p>
            <p className={styles.detail}>{step.detail}</p>
            <p className={styles.text}>{step.text}</p>
            <div className={styles.actions}>
              <Link
                href={step.ratesHref}
                className={page.btnOutline}
                data-cta-source={SOURCE}
                data-cta-package={step.packageLabel ?? undefined}
              >
                {step.ratesLabel}
              </Link>
              <Link href={step.inquiryHref} className={page.inlineLink}>{step.inquiryLabel}</Link>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
