// The couples packages as one list, each with who it is offered to. The
// figures live in PRICING_CATALOG and nowhere else; this only reads them.
// Public pages ask for the "public" audience, and every internal tool (the
// email assistant, invoices, contracts, the Pixieset extension) asks for
// "internal", so hiding a package from the website never hides it from a
// booking.

import { PRICING_CATALOG, type PackageVisibility } from "./pricingCatalog";

export type PackageAudience = keyof PackageVisibility;

export interface CatalogPackage {
  key: string;
  label: string;
  price: number;
  /** Null for a package sold as a window, not a length (the proposal). */
  durationMinutes: number | null;
  /** Null while no image minimum has been approved for the package. */
  minimumImages: number | null;
  visibility: PackageVisibility;
}

const couples = PRICING_CATALOG.couples;

function entry(key: string, pkg: { label: string; price: number; minimumImages: number | null; visibility: PackageVisibility; durationMinutes?: number }): CatalogPackage {
  return { key, label: pkg.label, price: pkg.price, durationMinutes: pkg.durationMinutes ?? null, minimumImages: pkg.minimumImages, visibility: pkg.visibility };
}

const COUPLES_CATALOG: readonly CatalogPackage[] = [
  ...Object.entries(couples.packages).map(([key, pkg]) => entry(key, pkg)),
  entry("engagementMini", couples.engagementMini),
];

/** Every couples package offered to that audience. */
export function couplesCatalogPackages(audience: PackageAudience): CatalogPackage[] {
  return COUPLES_CATALOG.filter((pkg) => pkg.visibility[audience]);
}

/** The engagement packages a booking can be on, shortest first: the unpublished mini and the full session. */
export function engagementBookingPackages(): CatalogPackage[] {
  return couplesCatalogPackages("internal")
    .filter((pkg) => pkg.key === "engagementMini" || pkg.key === "engagement")
    .sort((a, b) => (a.durationMinutes ?? 0) - (b.durationMinutes ?? 0));
}

const MINI_PACKAGE_NAMED = /\bmini[\s-]+(?:session|package|shoot)\b/i;
const ENGAGEMENT_MINI_LENGTH_NAMED = new RegExp(String.raw`\b${couples.engagementMini.durationMinutes}[\s-]*min`, "i");

/** Whether the text asks for the mini as a package ("your mini session"); "our mini schnauzer" names nothing. */
export function namesMiniPackage(text: string | null | undefined): boolean {
  return MINI_PACKAGE_NAMED.test(text ?? "");
}

/** Whether the text names the engagement mini, as a package or by its length. */
export function namesEngagementMini(text: string | null | undefined): boolean {
  return namesMiniPackage(text) || ENGAGEMENT_MINI_LENGTH_NAMED.test(text ?? "");
}

const SHORTER_SESSION = /\bmini\b|\b30[\s-]*min|\bhalf(?:\s+an)?[\s-]+hour\b|\b(?:short(?:er)?|quick(?:er)?|brief|small(?:er)?)\s+(?:engagement\s+|couples?\s+|photo\s+)?(?:session|shoot|package|option)\b|\bsomething\s+(?:shorter|quicker|smaller)\b|\bless\s+time\b|\bshorter\s+than\b/i;

/**
 * Whether the client asked, in their own words, for a shorter session. An
 * unpublished package is offered only on that footing: a client looking at
 * the standard packages is never told about it.
 */
export function asksForShorterSession(text: string | null | undefined): boolean {
  return SHORTER_SESSION.test(text ?? "");
}
