import { FAMILY_PORTFOLIO_PATH, GRAD_PORTFOLIO_PATH } from "./portfolioRoutes";
// lib/serviceRegistry.ts
// The services the public site sells, and where each one lives: its pricing
// page, portfolio, planning guide, and the inquiry-form value that books it.
// Prices and deliverables stay in pricingCatalog.ts; this file only ties the
// routes and labels together so pages, the contact form, and journal links
// reference one list. tests/unit/serviceConsistency.test.ts checks every path
// here against the real routes.

import { buildBookingIntentParams } from "./bookingIntent";
import type { ServiceType } from "./contentEngine/taxonomy";
import {
  COUPLES_GUIDE_PATH, COUPLES_SESSION_TYPE, ENGAGEMENT_SESSION_TYPE, PROPOSAL_SESSION_TYPE,
} from "./couplesRoutes";

export type PublicService = {
  id: "grads" | "couples" | "families" | "maternity" | "elopements" | "events";
  /** Content Engine / journal service this maps from, when there is one. */
  serviceType: ServiceType | null;
  label: string;
  pricingPath: string;
  portfolioPath: string | null;
  guidePath: string | null;
  /** Exact option value on the contact form's "Session type" select. */
  inquirySessionType: string;
  /** Listed on the /pricing hub. */
  onPricingHub: boolean;
};

export const PUBLIC_SERVICES: readonly PublicService[] = [
  {
    id: "grads", serviceType: "grads", label: "Graduation",
    pricingPath: "/pricing/grads", portfolioPath: GRAD_PORTFOLIO_PATH, guidePath: "/grad-guide",
    inquirySessionType: "Graduation Portrait", onPricingHub: true,
  },
  {
    id: "couples", serviceType: "couples", label: "Couples",
    pricingPath: "/pricing/couples", portfolioPath: "/portfolio/couples", guidePath: "/couples-guide",
    inquirySessionType: COUPLES_SESSION_TYPE, onPricingHub: true,
  },
  {
    id: "families", serviceType: "families", label: "Family",
    pricingPath: "/pricing/families", portfolioPath: FAMILY_PORTFOLIO_PATH, guidePath: "/family-guide",
    inquirySessionType: "Family Session", onPricingHub: true,
  },
  {
    id: "maternity", serviceType: "maternity", label: "Maternity",
    pricingPath: "/pricing/maternity", portfolioPath: null, guidePath: "/family-guide",
    inquirySessionType: "Maternity Session", onPricingHub: true,
  },
  {
    id: "elopements", serviceType: null, label: "Elopement",
    pricingPath: "/pricing/elopements", portfolioPath: null, guidePath: "/couples-guide",
    inquirySessionType: "Elopement / Courthouse Ceremony", onPricingHub: true,
  },
  {
    id: "events", serviceType: "events", label: "Event",
    pricingPath: "/pricing/events", portfolioPath: null, guidePath: null,
    inquirySessionType: "Event Coverage", onPricingHub: false,
  },
];

export function pricingInquiryHref(id: PublicService["id"]): string {
  const service = PUBLIC_SERVICES.find((entry) => entry.id === id);
  if (!service) throw new Error(`Missing public pricing service: ${id}`);
  const params = buildBookingIntentParams({ sourcePage: `${id}-pricing`, sessionType: service.inquirySessionType });
  return `/contact?${params}`;
}

/** Contact form "Session type" options: every service, then the open-ended ones. */
export const INQUIRY_SESSION_TYPES: readonly string[] = [
  // Engagement and proposal are couples packages with their own inquiry path,
  // so they sit right after the couples option.
  ...PUBLIC_SERVICES.flatMap((service) =>
    service.id === "couples"
      ? [service.inquirySessionType, ENGAGEMENT_SESSION_TYPE, PROPOSAL_SESSION_TYPE]
      : [service.inquirySessionType]),
  "Individual Portrait",
  "Other",
];

/** Inquiry-form value for a journal/engine service, if the site sells it. */
export function inquirySessionTypeFor(serviceType: ServiceType | null): string | null {
  if (!serviceType) return null;
  if (serviceType === "portraits") return "Individual Portrait";
  return PUBLIC_SERVICES.find((service) => service.serviceType === serviceType)?.inquirySessionType ?? null;
}

const GUIDE_LINK_LABELS: Record<string, string> = {
  "/grad-guide": "Open the graduation guide",
  "/couples-guide": "Open the couples guide",
  "/family-guide": "Open the family guide",
};

/**
 * The planning guide to offer after an inquiry of this session type. Engagement
 * and proposal inquiries are couples sessions; an unknown type gets no guide.
 */
export function guideLinkForSessionType(sessionType: string): { href: string; label: string } | null {
  const href = sessionType === ENGAGEMENT_SESSION_TYPE || sessionType === PROPOSAL_SESSION_TYPE
    ? COUPLES_GUIDE_PATH
    : PUBLIC_SERVICES.find((entry) => entry.inquirySessionType === sessionType)?.guidePath;
  const label = href ? GUIDE_LINK_LABELS[href] : undefined;
  return href && label ? { href, label } : null;
}
