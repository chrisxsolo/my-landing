// The couples conversion path: three next steps (portraits, engagement,
// surprise proposal), each handing the inquiry form its exact session type,
// with the proposal priced from the catalog and kept apart from the mini.
import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PRICING_CATALOG } from "@/lib/pricingCatalog";
import { formatCurrency as fc } from "@/lib/pricing";
import { parseBookingIntent } from "@/lib/bookingIntent";
import {
  couplesInquiryHref, couplesPackageInquiryHref, couplesPackageIntent, PROPOSAL_DURATION_LABEL,
} from "@/lib/couplesInquiry";
import {
  COUPLES_SESSION_TYPE, ENGAGEMENT_SESSION_TYPE, PROPOSAL_SESSION_TYPE,
} from "@/lib/couplesRoutes";
import { INQUIRY_SESSION_TYPES, guideLinkForSessionType } from "@/lib/serviceRegistry";
import { ctaMetaFromAnchor } from "@/lib/analytics/ctaMeta";
import { normalizeEventPath, sanitizeMeta } from "@/lib/contentEngine/trackEventRules";
import { isProposalStory } from "@/lib/blog/postService";
import { classifySession } from "@/lib/ai/sessionClassifier";
import { normalizeService } from "@/lib/revenue/enrich";

vi.mock("@/lib/professionalData", () => ({
  getPortfolioData: async () => ({ images: [], categories: [] }),
  getSiteSettings: async () => ({}),
}));
vi.mock("@/app/components/OptimizedPhoto", () => ({ default: () => null }));
vi.mock("@/lib/testimonialsData", () => ({ getContextualTestimonials: async () => [] }));

const couples = PRICING_CATALOG.couples.packages;

function intentOf(href: string) {
  expect(href.startsWith("/contact?")).toBe(true);
  return parseBookingIntent(new URLSearchParams(href.split("?")[1]));
}

function anchor(attributes: Record<string, string>): Element {
  return { getAttribute: (name: string) => attributes[name] ?? null } as unknown as Element;
}

function visibleText(html: string): string {
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
}

describe("couples inquiry links", () => {
  it("preselect a session type the form actually offers", () => {
    const links = [
      [couplesInquiryHref("couples-portfolio"), COUPLES_SESSION_TYPE],
      [couplesPackageInquiryHref("mini", "couples-pricing"), COUPLES_SESSION_TYPE],
      [couplesPackageInquiryHref("engagement", "couples-portfolio"), ENGAGEMENT_SESSION_TYPE],
      [couplesPackageInquiryHref("proposal", "couples-portfolio"), PROPOSAL_SESSION_TYPE],
    ] as const;
    for (const [href, sessionType] of links) {
      expect(intentOf(href).sessionType).toBe(sessionType);
      expect(INQUIRY_SESSION_TYPES).toContain(sessionType);
    }
  });

  it("carry the proposal as its catalog base price, before travel, with no other package's length", () => {
    const intent = intentOf(couplesPackageInquiryHref("proposal", "couples-pricing-proposal"));
    expect(intent).toMatchObject({
      package: couples.proposal.label,
      estimatedTotal: couples.proposal.price,
      travelPending: true,
      duration: PROPOSAL_DURATION_LABEL,
      sourcePage: "couples-pricing-proposal",
    });
    expect(PROPOSAL_DURATION_LABEL).toBe(`Up to ${couples.proposal.maxDurationMinutes} minutes`);
    expect(intent.location).toBeUndefined();
    expect(couplesPackageIntent("mini", "couples-pricing").duration).toBeUndefined();
  });

  it("new session types still classify and report as before downstream", () => {
    expect(classifySession(PROPOSAL_SESSION_TYPE, "").key).toBe("proposal");
    expect(classifySession(ENGAGEMENT_SESSION_TYPE, "").key).toBe("engagement");
    expect(normalizeService(PROPOSAL_SESSION_TYPE, true)).toBe("couples");
    expect(normalizeService(ENGAGEMENT_SESSION_TYPE, true)).toBe("couples");
  });

  it("offer the couples guide after an engagement or proposal inquiry", () => {
    for (const type of [COUPLES_SESSION_TYPE, ENGAGEMENT_SESSION_TYPE, PROPOSAL_SESSION_TYPE]) {
      expect(guideLinkForSessionType(type)?.href).toBe("/couples-guide");
    }
    expect(guideLinkForSessionType("Graduation Portrait")?.href).toBe("/grad-guide");
    expect(guideLinkForSessionType("Other")).toBeNull();
  });
});

describe("CTA analytics tags", () => {
  it("reads session type, package and source from an inquiry link, and nothing else", () => {
    const href = `${couplesPackageInquiryHref("proposal", "couples-portfolio")}&location=Baker+Beach&date=May+3`;
    expect(ctaMetaFromAnchor(anchor({ href }))).toEqual({
      sessionType: PROPOSAL_SESSION_TYPE, package: couples.proposal.label, source: "couples-portfolio",
    });
  });

  it("reads a pricing-section link from its data attributes; a bare /contact link has no tags", () => {
    expect(ctaMetaFromAnchor(anchor({
      href: "/pricing/couples#proposal", "data-cta-source": "couples-pricing", "data-cta-package": "Proposal Session",
    }))).toEqual({ package: "Proposal Session", source: "couples-pricing" });
    expect(ctaMetaFromAnchor(anchor({ href: "/contact" }))).toBeNull();
  });

  it("stores a source only when it is a short slug", () => {
    expect(sanitizeMeta({ source: "couples-portfolio", package: "Proposal Session" }))
      .toEqual({ source: "couples-portfolio", package: "Proposal Session" });
    expect(sanitizeMeta({ source: "Jane Doe jane@example.test" })).toBeNull();
    expect(sanitizeMeta({ location: "Baker Beach", name: "Jane", email: "jane@example.test" })).toBeNull();
  });

  it("accepts events from the couples portfolio", () => {
    expect(normalizeEventPath("/portfolio/couples?utm_source=ig")).toBe("/portfolio/couples");
  });
});

describe("proposal stories", () => {
  const tagToCategory = (tag: string) => (tag === "proposal" ? "proposals" : null);
  it("are recognised by category tag or title, and nothing else is", () => {
    expect(isProposalStory({ categoryTags: ["proposal"], tagToCategory, text: "Sunset at Baker Beach" })).toBe(true);
    expect(isProposalStory({ text: "Surprise Proposal at the Palace of Fine Arts" })).toBe(true);
    expect(isProposalStory({ categoryTags: ["professional"], tagToCategory, text: "Golden Hour Couples Photoshoot at Crissy Field" })).toBe(false);
  });
});

describe("/pricing/couples", () => {
  it("gives the proposal its own section and says the mini is not proposal coverage", async () => {
    const mod = await import("@/app/(professional)/pricing/couples/page");
    const html = renderToStaticMarkup(await mod.default());
    const text = visibleText(html);

    expect(html).toContain('id="proposal"');
    expect(html).toContain('id="engagement"');
    expect(html).toContain('href="/pricing/couples#proposal"');
    expect(text).toContain("Planning a surprise proposal?");
    expect(text).toMatch(/mini is for portraits\. It doesn.t include surprise proposal coverage/);
    expect(text).toContain("Plan a surprise proposal");
    expect(text).not.toMatch(/starting at\s*\$750/i);

    // The proposal section shows one price: never the 30- or 60-minute rates.
    const section = visibleText(html.slice(html.indexOf('id="proposal"'), html.indexOf("Which couples session should I book?")));
    expect(section).toContain(`${fc(couples.proposal.price)} base`);
    expect(section).toContain(`At least ${couples.proposal.minimumImages} professionally edited images`);
    expect(section).toContain("Two-week delivery");
    expect(section).toContain("buffer, not a requirement");
    for (const other of [couples.mini, couples["1hr"], couples.signature, couples.engagement]) {
      expect(section).not.toContain(fc(other.price));
    }
    expect(section).not.toMatch(/\b(30|60)[ -]min/i);
    expect(section).not.toContain("$50");
  });

  it("sends every package button to the form with that package", async () => {
    const mod = await import("@/app/(professional)/pricing/couples/page");
    const html = renderToStaticMarkup(await mod.default()).replace(/&amp;/g, "&");
    for (const id of ["mini", "1hr", "signature", "engagement", "proposal"] as const) {
      const source = id === "proposal" ? "couples-pricing-proposal" : "couples-pricing";
      expect(html).toContain(`href="${couplesPackageInquiryHref(id, source)}"`);
    }
  });
});
