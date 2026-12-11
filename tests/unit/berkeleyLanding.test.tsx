// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Berkeley, { generateMetadata } from "@/app/(professional)/grads/uc-berkeley/page";
import SchoolLandingTemplate from "@/app/components/SchoolLandingTemplate";
import { parseBookingIntent } from "@/lib/bookingIntent";
import { formatFee, graduationGroupTiers, PRICING_CATALOG } from "@/lib/pricingCatalog";

vi.mock("@/lib/pagePhotos/publicPages", () => ({
  getSchoolPagePhotos: async () => ({ hero: null, gallery: [], matchedCount: 0 }),
}));
vi.mock("@/lib/testimonialsData", () => ({ getContextualTestimonials: async () => [] }));
vi.mock("@/lib/professionalData", () => ({
  getBlogPostSummaries: async () => [
    { slug: "my-uc-berkeley-grad", title: "UC Berkeley grad in winter" },
    { slug: "stanford-grad", title: "Stanford graduation" },
  ],
}));

async function renderPage() {
  const page = Berkeley();
  expect(page.type).toBe(SchoolLandingTemplate);
  const html = renderToStaticMarkup(await SchoolLandingTemplate(page.props));
  return new DOMParser().parseFromString(html, "text/html");
}

const { packages, standardMinimumImages, groupMinimumImagesPerPerson } = PRICING_CATALOG.graduation;

describe("Berkeley graduation landing page", () => {
  it("keeps its canonical address and distinguishes booking from the separate location guide", async () => {
    const meta = await generateMetadata();
    expect(meta.alternates?.canonical).toBe("/grads/uc-berkeley");
    expect(meta.title).toMatch(/UC Berkeley Grad Photos/i);
    expect(meta.description).toContain(formatFee(packages.mini.price));
    const doc = await renderPage();
    expect(doc.querySelectorAll("h1")).toHaveLength(1);
    expect(doc.querySelector('a[href="#pricing"]')).toBeTruthy();
    expect(doc.querySelector('a[href="/grads/uc-berkeley/spots#route"]')).toBeTruthy();
    expect(doc.querySelector('a[href="/blog/my-uc-berkeley-grad"]')).toBeTruthy();
    expect(doc.querySelector('a[href="/blog/stanford-grad"]')).toBeNull();
    expect(doc.querySelectorAll("details summary").length).toBeGreaterThanOrEqual(6);
  });

  it("pairs visible solo and group rates with their own image minimums and offer units", async () => {
    const doc = await renderPage();
    const copy = doc.querySelector("#pricing")?.textContent;
    expect(copy).toContain(standardMinimumImages + "+ edited");
    expect(copy).toContain(groupMinimumImagesPerPerson + "+ edited photos per graduate");
    const service = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'),
      el => JSON.parse(el.textContent!)).find(s => s["@type"] === "Service");
    for (const pack of Object.values(packages)) {
      expect(copy).toContain(formatFee(pack.price));
      expect(service.offers).toContainEqual(expect.objectContaining({ price: pack.price, priceCurrency: "USD" }));
    }
    for (const tier of graduationGroupTiers()) {
      expect(copy).toContain(formatFee(tier.ratePerPerson));
      expect(service.offers).toContainEqual(expect.objectContaining({
        priceSpecification: expect.objectContaining({ price: tier.ratePerPerson, unitText: "graduate" }),
      }));
    }
  });

  it("preselects the right graduate and duration without quoting a total", async () => {
    const doc = await renderPage();
    const intents = Array.from(doc.querySelectorAll<HTMLAnchorElement>('#pricing a[href^="/contact"]'),
      a => parseBookingIntent(new URL(a.getAttribute("href")!, "https://www.soloxsnaps.com").searchParams));
    for (const pack of Object.values(packages)) {
      expect(intents).toContainEqual(expect.objectContaining({
        school: "UC Berkeley", sessionType: "Graduation Portrait", headcount: 1,
        duration: pack.durationMinutes + " minutes",
      }));
    }
    expect(intents.every(i => i.estimatedTotal === undefined)).toBe(true);
  });
});
