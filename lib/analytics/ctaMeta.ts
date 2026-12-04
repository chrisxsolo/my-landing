// What a clicked CTA was for, read off the link itself. One listener per page
// (VisitorTracker or ContentEventBeacon) reports the click, so tagging happens
// here instead of in a second per-button handler that would count it twice.
//
// Only the session type, package and source page are kept. A booking link can
// also carry a date or an area; those never leave the page through analytics.

import { parseBookingIntent } from "@/lib/bookingIntent";

const CONTACT_PATH = "/contact";

/** Links to the inquiry form, plus pricing-section links marked as CTAs. */
export const CTA_SELECTOR = `a[href^='${CONTACT_PATH}'], a[data-cta-source]`;

export type CtaMeta = { sessionType?: string; package?: string; source?: string };

function compact(meta: CtaMeta): CtaMeta | null {
  const entries = Object.entries(meta).filter(([, value]) => Boolean(value));
  return entries.length ? (Object.fromEntries(entries) as CtaMeta) : null;
}

export function ctaMetaFromAnchor(anchor: Element): CtaMeta | null {
  const href = anchor.getAttribute("href") ?? "";
  if (href.startsWith(CONTACT_PATH)) {
    const intent = parseBookingIntent(new URLSearchParams(href.split("?")[1]?.split("#")[0] ?? ""));
    return compact({ sessionType: intent.sessionType, package: intent.package, source: intent.sourcePage });
  }
  return compact({
    sessionType: anchor.getAttribute("data-cta-session-type") ?? undefined,
    package: anchor.getAttribute("data-cta-package") ?? undefined,
    source: anchor.getAttribute("data-cta-source") ?? undefined,
  });
}
