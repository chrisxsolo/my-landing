// Renders every public pricing page (server components) and asserts that the
// prices, add-ons, minimums, turnaround, and policy language they show all come
// from the central catalog (lib/pricingCatalog.ts) — never a hardcoded literal.
//
// All expected strings are DERIVED from PRICING_CATALOG here, so this test tracks
// the catalog automatically and only fails on genuine page↔catalog drift (e.g. the
// family expedited add-on silently rendering $75 instead of the catalog's $150).
//
// The pages fetch from Supabase; we mock that data layer to return no photos, so
// the render exercises only the catalog-driven copy.
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  PRICING_CATALOG,
  getBookingPolicyItems,
} from "@/lib/pricingCatalog";
import { formatCurrency as fc } from "@/lib/pricing";

vi.mock("@/lib/professionalData", () => ({
  getPortfolioData: async () => ({ images: [], categories: [] }),
  getSiteSettings: async () => ({}),
}));

// Keep next/image out of the server render.
vi.mock("@/app/components/OptimizedPhoto", () => ({ default: () => null }));

// Contextual testimonials hit Supabase; mock the data layer to return none so
// the render exercises only the catalog-driven copy.
vi.mock("@/lib/testimonialsData", () => ({
  getContextualTestimonials: async () => [],
}));

async function renderPage(
  importer: () => Promise<{ default: (props?: unknown) => unknown }>,
): Promise<string> {
  const mod = await importer();
  const element = (await mod.default()) as Parameters<typeof renderToStaticMarkup>[0];
  return renderToStaticMarkup(element);
}

// Visible text only (strips tags + attributes — CSS-module class names like
// "estimatorDeposit" live in attributes and must not trip the copy checks).
function visibleText(html: string): string {
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
}

function expectAll(html: string, needles: string[]) {
  for (const needle of needles) {
    expect(html, `expected rendered page to contain ${JSON.stringify(needle)}`).toContain(needle);
  }
}

function expectInquiryLinks(html: string, sessionType: string) {
  const links = [...html.matchAll(/href="(\/contact[^"]*)"/g)];
  expect(links.length).toBeGreaterThan(1);
  for (const [, href] of links) {
    const url = new URL(href.replaceAll("&amp;", "&"), "https://www.soloxsnaps.com");
    expect(url.searchParams.get("sessionType")).toBe(sessionType);
  }
}

const TWO_WEEK = `${PRICING_CATALOG.standardTurnaroundDays / 7}-week`;
const POLICY = getBookingPolicyItems();

describe("pricing pages render values from the catalog, not hardcoded literals", () => {
  it("families page matches the catalog (incl. the $150 expedited add-on)", async () => {
    const f = PRICING_CATALOG.families;
    const html = await renderPage(() => import("@/app/(professional)/pricing/families/page"));
    expectInquiryLinks(html, "Family Session");

    expectAll(html, [
      fc(f.packages.standard.price), // $350
      fc(f.packages.extended.price), // $500
      `Minimum ${f.packages.standard.minimumImages}`, // Minimum 10
      `Minimum ${f.packages.extended.minimumImages}`, // Minimum 30
      f.addOns.extraLocation.displayPrice, // $125
      f.addOns.expedited.displayPrice, // $150  ← the drift the prod page got wrong ($75)
      f.addOns.extendedFamily.displayPrice, // $50-$75
      f.addOns.extra30Minutes.displayPrice, // $100 / 30 min
      TWO_WEEK,
      ...POLICY,
    ]);
    expect(visibleText(html).toLowerCase()).not.toContain("deposit");
  });

  it("graduation page matches the catalog", async () => {
    const g = PRICING_CATALOG.graduation;
    const html = await renderPage(() => import("@/app/(professional)/pricing/grads/page"));
    expectInquiryLinks(html, "Graduation Portrait");

    expectAll(html, [
      fc(g.packages.mini.price), // $325
      fc(g.packages.standard.price), // $425
      `${g.packages.mini.durationMinutes}-min mini`, // the entry price names its length
      g.packages.mini.label,
      g.packages.standard.label,
      fc(g.addOns.extraOutfit.price), // $75
      fc(g.addOns.secondLocation.price), // $125
      fc(g.addOns.expedited.price), // $150
      fc(g.addOns.champagne.price), // $15
      `${fc(g.groupRatesPerPerson[2])} per person`, // $350 per person
      `${fc(g.groupRatesPerPerson[5])} per person`, // $275 per person
      "6-8 people",
      `${fc(g.groupRatesPerPerson[8])} per person`, // $250 per person
      `${g.headcountRules.groupMaxPeople + 1} or more`,
      "Custom quote",
      `${g.standardMinimumImages}+`, // 50+
      `${g.groupMinimumImagesPerPerson}+`, // 25+
      TWO_WEEK,
      ...POLICY,
    ]);
    const text = visibleText(html);
    expect(text.toLowerCase()).not.toContain("deposit");
    // Graduation is two packages, never an hourly rate.
    expect(text).not.toMatch(/per hour|\/\s?hr\b|hourly/i);
  });

  it("couples page matches the catalog", async () => {
    const c = PRICING_CATALOG.couples;
    const html = await renderPage(() => import("@/app/(professional)/pricing/couples/page"));

    expectAll(html, [
      fc(c.packages.mini.price), // $350
      fc(c.packages["1hr"].price), // $450
      fc(c.packages.signature.price), // $575
      fc(c.packages.engagement.price), // $650
      fc(c.packages.proposal.price), // $750
      `+${fc(c.addOns.extraLocation.price)}`, // +$125
      `+${fc(c.addOns.extra30Minutes.price)}`, // +$175
      `+${fc(c.addOns.expedited.price)}`, // +$150
      c.addOns.advancedRetouching.displayPrice, // $25 / image
      `Minimum ${c.packages.signature.minimumImages}`, // Minimum 60
      TWO_WEEK,
      ...POLICY,
    ]);
    expect(visibleText(html).toLowerCase()).not.toContain("deposit");
    // Video is not an offered deliverable.
    expect(visibleText(html).toLowerCase()).not.toMatch(/\bvideo\b|\breel\b/);
  });

  it("maternity page matches the catalog and doesn't borrow family prices", async () => {
    const m = PRICING_CATALOG.maternity;
    const html = await renderPage(() => import("@/app/(professional)/pricing/maternity/page"));

    expectAll(html, [
      fc(m.price), // $500
      `+${fc(m.addOns.extraOutfit.price)}`, // +$75
      `+${fc(m.addOns.secondLocation.price)}`, // +$125
      `+${fc(m.addOns.expedited.price)}`, // +$150
      `Minimum ${m.minimumImages} professionally edited images`,
      "Partner and immediate family included",
      `${m.durationMinutes / 60}-hour session`,
      TWO_WEEK,
      ...POLICY,
    ]);
    const text = visibleText(html);
    expect(text.toLowerCase()).not.toContain("deposit");
    expect(text).not.toContain(fc(PRICING_CATALOG.families.packages.standard.price)); // $350
  });

  it("elopement page matches the catalog, including the 2-hour base", async () => {
    const e = PRICING_CATALOG.elopement;
    const hours = e.durationMinutes / 60;
    const html = await renderPage(() => import("@/app/(professional)/pricing/elopements/page"));
    expectInquiryLinks(html, "Elopement / Courthouse Ceremony");

    expectAll(html, [
      fc(e.startingPrice), // $950
      `+${fc(e.addOns.extraLocation.price)}`, // +$125
      e.addOns.extraCoverage.displayPrice, // Custom quote
      `${hours} Hours of coverage`, // 2 Hours of coverage
      `Minimum ${e.minimumImages} professionally edited images`, // Minimum 60
      `${e.minimumImages}+ edited images`,
      TWO_WEEK,
      ...POLICY,
    ]);
    const text = visibleText(html);
    expect(text.toLowerCase()).not.toContain("deposit");
    // $950 is a floor for 2 hours, never a promise of open-ended coverage, and
    // no other duration may appear.
    expect(text).not.toMatch(/\bunlimited\b/i);
    expect(text).toMatch(/Longer coverage is quoted individually/);
    const durations = [...text.matchAll(/\b(\d+(?:\.\d+)?)\s*(?:hour|hr)s?\b/gi)].map((m) => Number(m[1]));
    expect(new Set(durations)).toEqual(new Set([hours]));
    // The second location buys a stop, not more time.
    expect(text).toMatch(/second stop within the 2 hours, not extra coverage time/);
    // Existing prices must not appear on the new page.
    for (const price of [750, 650, 575, 450, 350]) {
      expect(text).not.toContain(`$${price}`);
    }
    // This render has no photos at all. Rather than borrowing a graduation
    // portrait, the page shows none and collapses the package to one column so
    // no empty media slot is left behind.
    expect(html.match(/<img\b/g)).toBeNull();
    expect(html).toContain("grid-template-columns:minmax(0, 1fr)");
  });

  it("events page matches the catalog", async () => {
    const e = PRICING_CATALOG.events;
    const html = await renderPage(() => import("@/app/(professional)/pricing/events/page"));
    expectInquiryLinks(html, "Event Coverage");

    expectAll(html, [
      fc(e.smallEvent.hourlyRate), // $500
      fc(e.mediumEvent.hourlyRate), // $450
      fc(e.mediumEvent.exampleHours[0] * e.mediumEvent.hourlyRate), // $1,800
      fc(e.largeEvent.halfDayPrice), // $2,200
      fc(e.largeEvent.fullDayStartingPrice), // $4,000
      e.addOns.secondShooter.displayPrice, // $100-$150 / hr
      e.addOns.expedited.displayPrice, // $250-$500
      e.addOns.travel.displayPrice, // $0.70 / mile (round trip) + tolls
      "Included within San Francisco.",
      e.smallEvent.turnaroundLabel, // 1-2 week standard turnaround
    ]);
    expect(visibleText(html).toLowerCase()).not.toContain("deposit");
  });

  it("rates overview page matches the catalog", async () => {
    const html = await renderPage(() => import("@/app/(professional)/pricing/page"));

    expectAll(html, [
      `${fc(PRICING_CATALOG.graduation.packages.mini.price)} / ${PRICING_CATALOG.graduation.packages.mini.durationMinutes}-min mini`, // $325 / 30-min mini
      fc(PRICING_CATALOG.graduation.packages.standard.price), // $425
      fc(PRICING_CATALOG.families.packages.standard.price), // $350
      fc(PRICING_CATALOG.couples.packages.mini.price), // $350
      fc(PRICING_CATALOG.elopement.startingPrice), // $950
      `${PRICING_CATALOG.graduation.standardMinimumImages}+`, // 50+
      `${PRICING_CATALOG.couples.packages.mini.minimumImages}+`, // 25+
    ]);
    const text = visibleText(html);
    expect(text.toLowerCase()).not.toContain("deposit");
    expect(text).not.toMatch(/\/\s?hr\b|per hour/i);
  });
});
