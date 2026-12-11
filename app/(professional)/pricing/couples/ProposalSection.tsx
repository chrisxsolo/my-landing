// The dedicated surprise-proposal package on /pricing/couples (#proposal).
// Kept apart from the couples package grid so a visitor planning a proposal
// compares one price against what it includes, not against portrait sessions.
// Every figure comes from PRICING_CATALOG through lib/couplesInquiry.

import ProposalTravelEstimate from "@/app/components/ProposalTravelEstimate";
import { formatCurrency } from "@/lib/pricing";
import {
  PROPOSAL_DURATION_LABEL, PROPOSAL_PACKAGE, PROPOSAL_TURNAROUND_WEEKS,
} from "@/lib/couplesInquiry";
import { COUPLES_PROPOSAL_ANCHOR } from "@/lib/couplesRoutes";
import pricing from "@/app/(professional)/pricing/Pricing.module.css";
import styles from "./ProposalSection.module.css";

const WEEK_WORDS: Record<number, string> = { 1: "One", 2: "Two", 3: "Three" };
const turnaround = `${WEEK_WORDS[PROPOSAL_TURNAROUND_WEEKS] ?? PROPOSAL_TURNAROUND_WEEKS}-week delivery`;

const INCLUDED = [
  "Planning and coordination before the day",
  "Coverage of the proposal itself",
  "Portraits together right afterward",
  `At least ${PROPOSAL_PACKAGE.minimumImages} professionally edited images`,
  "Private online gallery",
  turnaround,
];

export default function ProposalSection() {
  const price = formatCurrency(PROPOSAL_PACKAGE.price);
  return (
    <section
      id={COUPLES_PROPOSAL_ANCHOR}
      className={`${pricing.pricingShell} ${styles.section}`}
      aria-labelledby="proposal-package-title"
    >
      <div className={styles.panel}>
        <div className={styles.details} data-reveal>
          <p className={pricing.pricingKicker}>Surprise proposals</p>
          <h2 id="proposal-package-title" className={styles.heading}>Surprise proposal photography</h2>
          <p className={styles.priceLine}>
            <span className={styles.price}>{price}</span>
            <span className={styles.priceMeta}>base · {PROPOSAL_DURATION_LABEL.toLowerCase()}</span>
          </p>
          <ul className={pricing.couplesCardList}>
            {INCLUDED.map((item) => <li key={item}>{item}</li>)}
          </ul>
          <div className={styles.notes}>
            <p>
              <strong>The {PROPOSAL_PACKAGE.maxDurationMinutes} minutes is a buffer, not a requirement.</strong>{" "}
              Proposals rarely start on the minute, so the window leaves room for the moment and unhurried portraits
              afterward. Finishing early doesn&rsquo;t lower the {price} base.
            </p>
            <p>
              <strong>Travel depends on the location.</strong>{" "}
              San Francisco spots have no travel fee. Anywhere else, travel is added for that specific location and
              confirmed with you before anything is booked.
            </p>
          </div>
        </div>
        <div className={styles.estimate}>
          <ProposalTravelEstimate source="couples-pricing-proposal" />
        </div>
      </div>
    </section>
  );
}
