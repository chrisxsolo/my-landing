// lib/couplesInquiry.ts
// The three couples paths (portraits, engagement, surprise proposal) and the
// inquiry link each one hands to /contact. Every couples CTA builds its link
// here, so the session type, package and price the form shows always come from
// PRICING_CATALOG and travel through the shared BookingIntent query string.

import { buildBookingIntentParams, type BookingIntent } from "./bookingIntent";
import { PRICING_CATALOG } from "./pricingCatalog";
import {
  COUPLES_SESSION_TYPE, ENGAGEMENT_SESSION_TYPE, PROPOSAL_SESSION_TYPE,
} from "./couplesRoutes";

const packages = PRICING_CATALOG.couples.packages;

export type CouplesPackageId = keyof typeof packages;

/** Where a CTA lives. Sent to analytics, so these are fixed slugs, never free text. */
export type CouplesCtaSource =
  | "couples-portfolio" | "couples-pricing" | "couples-pricing-proposal"
  | "couples-guide" | "journal";

export const PROPOSAL_PACKAGE = packages.proposal;
export const PROPOSAL_DURATION_LABEL = `Up to ${PROPOSAL_PACKAGE.maxDurationMinutes} minutes`;
export const PROPOSAL_TURNAROUND_WEEKS = PRICING_CATALOG.standardTurnaroundDays / 7;

/** The inquiry session type a couples package books under. */
export function sessionTypeForCouplesPackage(packageId: CouplesPackageId): string {
  if (packageId === "proposal") return PROPOSAL_SESSION_TYPE;
  if (packageId === "engagement") return ENGAGEMENT_SESSION_TYPE;
  return COUPLES_SESSION_TYPE;
}

/**
 * Intent for one couples package. The price is carried as "before travel"
 * because no location has been reviewed at this point. A proposal never
 * carries another package's length: it is one base price for its own window.
 */
export function couplesPackageIntent(packageId: CouplesPackageId, sourcePage: CouplesCtaSource): BookingIntent {
  const pkg = packages[packageId];
  return {
    sourcePage,
    sessionType: sessionTypeForCouplesPackage(packageId),
    package: pkg.label,
    ...(packageId === "proposal" ? { duration: PROPOSAL_DURATION_LABEL } : {}),
    estimatedTotal: pkg.price,
    travelPending: true,
  };
}

function contactHref(intent: BookingIntent): string {
  return `/contact?${buildBookingIntentParams(intent).toString()}`;
}

/** /contact link with the package and its session type preselected. */
export function couplesPackageInquiryHref(packageId: CouplesPackageId, sourcePage: CouplesCtaSource): string {
  return contactHref(couplesPackageIntent(packageId, sourcePage));
}

/** /contact link for couples portraits with no package chosen yet. */
export function couplesInquiryHref(sourcePage: CouplesCtaSource): string {
  return contactHref({ sourcePage, sessionType: COUPLES_SESSION_TYPE });
}
