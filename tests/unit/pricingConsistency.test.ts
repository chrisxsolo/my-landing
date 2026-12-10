// One price per item, on every surface that states it.
//
// The rate card is code (lib/pricingCatalog.ts). This suite walks each priced
// item and checks that the public estimator, Draft AI's facts and quote check,
// the FAQ copy, the contract generator, payment totals and the Pixieset
// extension all land on the same number, so a change to one surface alone
// fails here instead of in a client's inbox.
//
// Payment totals (lib/paymentTotalInference.ts) price graduations and couples
// sessions only; maternity and family return 0 there and are not asserted.

import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { PRICING_CATALOG, addOnPriceValues, calculatePaymentSchedule } from "@/lib/pricingCatalog";
import {
  calculateCouplesEstimate, calculateGraduationEstimate, graduationSessionPrice, type EstimateInput,
} from "@/lib/pricing";
import { verifiedTravelFee } from "@/lib/travelFee";
import { catalogSessionTotalCents } from "@/lib/paymentTotalInference";
import { resolveContractPricing, type ExtractedPricing } from "@/lib/contractPricing";
import { buildPricingFacts, buildTravelFact } from "@/lib/ai/businessFacts";
import { buildQuoteInputForInquiry } from "@/lib/ai/inquiryQuote";
import { authoritativeQuote, checkDraftQuote } from "@/lib/ai/quotePricing";
import { buildEmailContext } from "@/lib/ai/buildEmailContext";
import { validateEmailDraft } from "@/lib/ai/validateEmailDraft";
import { generateDraft } from "@/lib/ai/emailOperations";
import { FAQS as GRAD_FAQ } from "@/app/(professional)/faq/graduation/graduationFaqData";
import { FAQS as FAMILY_FAQ } from "@/app/(professional)/family-guide/faq/familyFaqData";
import { FAQS as COUPLES_FAQ } from "@/app/(professional)/couples-guide/faq/couplesFaqData";
import { FAQS as GENERAL_FAQ } from "@/app/(professional)/faq/faqData";
import { AVAILABILITY, NOW, fakeCaller, inquiry } from "./ai/fixtures";

const grad = PRICING_CATALOG.graduation;
const couples = PRICING_CATALOG.couples;
const SJSU = "San Jose State University";
const SJSU_FEE = verifiedTravelFee("sjsu");
const NO_PRICE: ExtractedPricing = { agreedTotal: null, sessionPrice: null, addOns: [], travelFee: null, includesTravel: null };
const sjsuBooking = { sessionType: "Graduation", school: SJSU, location: null, message: "" };

const faqText = (faqs: typeof GRAD_FAQ) => faqs.flatMap((g) => g.items.map((i) => i.a)).join("\n");

const BASE_ESTIMATE: EstimateInput = {
  school: "sjsu", people: 1, sessionLength: "1hr",
  extraOutfit: false, secondLocation: false, expedited: false, champagne: false,
};

/** The extension's hand-mirrored constants, read as the values the file declares. */
function pixiesetConstants() {
  const source = readFileSync("pixieset-extension/extensionPricing.js", "utf8");
  const literal = (name: string) => {
    const match = source.match(new RegExp(`const ${name} = ([^;]+);`));
    if (!match) throw new Error(`${name} is not declared in extensionPricing.js`);
    return new Function(`return ${match[1]}`)() as Record<string, number> & number;
  };
  return {
    gradPackages: literal("GRAD_PACKAGE_PRICES") as unknown as Record<"mini" | "standard", number>,
    groupRates: literal("GROUP_RATES_PER_PERSON") as Record<string, number>,
    groupMaxPeople: Number(literal("GROUP_MAX_PEOPLE")),
    travelFees: literal("TRAVEL_FEES") as Record<string, number>,
    flatRates: literal("SERVICE_FLAT_RATES") as Record<string, number>,
  };
}
const pixieset = pixiesetConstants();

/** The extension's calculator itself, run as the content script runs it. */
function pixiesetCalcPrice(inquiry: Record<string, unknown>): { sessionBase: number | null; travelFee: number | null } {
  const context = vm.createContext({ inquiry });
  vm.runInContext(readFileSync("pixieset-extension/extensionPricing.js", "utf8"), context);
  return vm.runInContext("calcPrice(inquiry)", context);
}

describe("graduation sessions", () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])("price %i graduate(s) the same everywhere", (people) => {
    const session = graduationSessionPrice(people)!;
    const estimate = calculateGraduationEstimate({ ...BASE_ESTIMATE, people, sessionLength: people >= 3 ? "1.5hr" : "1hr" });
    expect(estimate.sessionBase).toBe(session);

    const facts = buildPricingFacts({ sessionType: "Graduation", message: "", people });
    expect(facts.basePrices).toContain(session);
    const quote = authoritativeQuote(buildQuoteInputForInquiry({ sessionType: "Graduation", school: SJSU, people }).input);
    expect(quote?.lines.map((l) => l.amount)).toEqual([session, SJSU_FEE]);

    expect(resolveContractPricing({ ...sjsuBooking, people }, { ...NO_PRICE, sessionPrice: session }))
      .toMatchObject({ status: "ok", total: session + SJSU_FEE });
    // Payment totals need the length for one graduate (two packages are possible).
    const message = people <= 1 ? "a 1 hour session" : "";
    expect(catalogSessionTotalCents({ session_type: "Graduation", school: SJSU, message, people })).toBe((session + SJSU_FEE) * 100);

    const pixiesetSession = people <= 1 ? pixieset.gradPackages.standard : pixieset.groupRates[people] * people;
    expect(pixiesetSession).toBe(session);
  });

  it("prices the 30-minute mini the same everywhere, for one graduate only", () => {
    const mini = grad.packages.mini;
    expect(graduationSessionPrice(1, mini.durationMinutes)).toBe(mini.price);
    expect(calculateGraduationEstimate({ ...BASE_ESTIMATE, sessionLength: "30min" }).sessionBase).toBe(mini.price);
    expect(buildPricingFacts({ sessionType: "Graduation", message: "", people: 1 }).basePrices).toContain(mini.price);
    expect(authoritativeQuote(buildQuoteInputForInquiry({ sessionType: "Graduation", school: SJSU, message: "a 30 minute mini", people: 1 }).input)?.total).toBe(mini.price + SJSU_FEE);
    expect(catalogSessionTotalCents({ session_type: "Graduation", school: SJSU, message: "the 30 min mini please", people: 1 })).toBe((mini.price + SJSU_FEE) * 100);
    expect(pixieset.gradPackages.mini).toBe(mini.price);
    expect(calculateGraduationEstimate({ ...BASE_ESTIMATE, people: 2, sessionLength: "30min" }).sessionBase).toBe(graduationSessionPrice(2));
  });

  it("stops at eight graduates on every surface", () => {
    expect(pixieset.groupMaxPeople).toBe(grad.headcountRules.groupMaxPeople);
    expect(Object.keys(pixieset.groupRates).map(Number).sort((a, b) => a - b)).toEqual(Object.keys(grad.groupRatesPerPerson).map(Number).sort((a, b) => a - b));
    expect(graduationSessionPrice(9)).toBeNull();
    expect(buildPricingFacts({ sessionType: "Graduation", message: "", people: 9 }).needsManualQuote).toMatch(/quoted by hand/);
    expect(authoritativeQuote(buildQuoteInputForInquiry({ sessionType: "Graduation", school: SJSU, people: 9 }).input)).toBeNull();
    expect(catalogSessionTotalCents({ session_type: "Graduation", school: SJSU, message: "", people: 9 })).toBe(0);
    expect(resolveContractPricing({ ...sjsuBooking, people: 9 }, NO_PRICE)).toMatchObject({ status: "review" });
  });

  const toggles = {
    extraOutfit: grad.addOns.extraOutfit, secondLocation: grad.addOns.secondLocation,
    expedited: grad.addOns.expedited, champagne: grad.addOns.champagne,
  } as const;

  it.each(Object.keys(toggles) as (keyof typeof toggles)[])("add-on %s is one price on every surface", (key) => {
    const addOn = toggles[key];
    const estimate = calculateGraduationEstimate({ ...BASE_ESTIMATE, [key]: true });
    expect(estimate.addons).toBe(addOn.price);
    expect(buildPricingFacts({ sessionType: "Graduation", message: "", people: 1 }).addOnPrices).toContain(addOn.price);
    expect(faqText(GRAD_FAQ)).toContain(`$${addOn.price}`);
    const contract = resolveContractPricing(sjsuBooking, {
      ...NO_PRICE, sessionPrice: grad.packages.standard.price, addOns: [{ label: addOn.label, amount: addOn.price }],
    });
    expect(contract).toMatchObject({ status: "ok", total: estimate.subtotal });
  });

  // Named lengths in the words a client uses, for one graduate and for groups.
  const EXTENSION_LENGTHS: [number, string, number][] = [
    [1, "a 30 minute mini", 30], [1, "a 1 hour session", 60], [1, "1 hour 30 minutes", 90], [1, "2 hours", 120],
    [2, "a 1 hour session", 60], [2, "90 minutes", 90], [2, "2 hours", 120],
    [3, "90 minutes", 90], [3, "2 hours", 120], [4, "1.5 hours", 90], [5, "two hours", 120],
    [8, "2 hours", 120], [8, "2 hours and 30 minutes", 150],
  ];
  it.each(EXTENSION_LENGTHS)("the extension prices %i graduate(s) for %j as the site does", (people, message, minutes) => {
    const calc = pixiesetCalcPrice({ session_type: "graduation", school: "SJSU", people: String(people), message });
    expect(calc.sessionBase).toBe(graduationSessionPrice(people, minutes));
    expect(calc.travelFee).toBe(SJSU_FEE);
  });

  it("the extension prices a group that names no length, or a shorter one, at its included time", () => {
    for (const people of [2, 3, 8]) {
      expect(pixiesetCalcPrice({ session_type: "graduation", people: String(people), message: "" }).sessionBase).toBe(graduationSessionPrice(people));
      expect(pixiesetCalcPrice({ session_type: "graduation", people: String(people), message: "the 30 minute mini" }).sessionBase).toBe(graduationSessionPrice(people));
    }
    expect(pixiesetCalcPrice({ session_type: "graduation", people: "9", message: "2 hours" }).sessionBase).toBeNull();
  });

  it("quotes the extra 30 minutes at the catalog price", () => {
    expect(buildPricingFacts({ sessionType: "Graduation", message: "", people: 1 }).lines.join(" "))
      .toContain(`$${grad.addOns.extra30Minutes.price} for each extra 30 minutes`);
    expect(calculateGraduationEstimate({ ...BASE_ESTIMATE, people: 2, sessionLength: "1.5hr" }).sessionBase)
      .toBe(graduationSessionPrice(2)! + grad.addOns.extra30Minutes.price);
  });
});

describe("SJSU travel", () => {
  it("is the approved fee on every surface", () => {
    expect(grad.travelFees.sjsu).toBe(SJSU_FEE);
    expect(calculateGraduationEstimate(BASE_ESTIMATE).travelFee).toBe(SJSU_FEE);
    expect(buildTravelFact(SJSU, null)).toContain(`$${SJSU_FEE}.`);
    expect(faqText(GRAD_FAQ)).toContain(`SJSU ($${SJSU_FEE})`);
    const contract = resolveContractPricing(sjsuBooking, { ...NO_PRICE, sessionPrice: grad.packages.standard.price });
    expect(contract.lines.at(-1)).toEqual({ label: `Travel fee (${SJSU})`, amount: SJSU_FEE });
    expect(calculatePaymentSchedule(grad.packages.standard.price + SJSU_FEE).retainer * 2).toBe(grad.packages.standard.price + SJSU_FEE);
    expect(pixieset.travelFees.sjsu).toBe(SJSU_FEE);
  });

  it("keeps every campus fee the extension mirrors equal to the catalog", () => {
    for (const [key, fee] of Object.entries(pixieset.travelFees)) {
      expect(grad.travelFees[key as keyof typeof grad.travelFees] ?? 0, key).toBe(fee);
    }
  });
});

describe("couples packages", () => {
  const packages = {
    mini: { key: "mini", sessionType: "Couples", message: "a mini session" },
    "1hr": { key: "1hr", sessionType: "Couples", message: "" },
    signature: { key: "signature", sessionType: "Couples", message: "the signature package" },
    engagement: { key: "engagement", sessionType: "Engagement", message: "" },
    proposal: { key: "proposal", sessionType: "Proposal", message: "" },
  } as const;

  it.each(Object.values(packages))("$key is one price on every surface", ({ key, sessionType, message }) => {
    const price = couples.packages[key].price;
    expect(calculateCouplesEstimate({
      packageKey: key, location: "sf", extraLocation: false, extraOutfit: false,
      extra30Min: false, proofingGallery: false, rushPreview: false, expedited: false,
    }).sessionBase).toBe(price);
    expect(buildPricingFacts({ sessionType, message }).basePrices).toContain(price);
    expect(catalogSessionTotalCents({ session_type: sessionType, message, school: null, location: null })).toBe(price * 100);
    expect(resolveContractPricing(
      { sessionType, school: null, location: "Golden Gate Park", message }, { ...NO_PRICE, sessionPrice: price },
    )).toMatchObject({ status: "ok", total: price });
  });

  it("prices an engaged couple's mini session as the engagement mini, not the 90-minute session", () => {
    const message = "My fiancée and I recently got engaged! We're interested in your mini session around sunset.";
    expect(catalogSessionTotalCents({ session_type: "Couples Session", message, school: null, location: "Pier 7" }))
      .toBe(couples.engagementMini.price * 100);
    expect(catalogSessionTotalCents({ session_type: "Engagement", message: "our mini schnauzer is coming along", school: null, location: null }))
      .toBe(couples.packages.engagement.price * 100);
  });

  it("makes the mini the rate-card price in Draft AI when an engaged couple asks for it by name", () => {
    const { engagementMini: mini, packages: { engagement } } = couples;
    const message = "My fiancée and I recently got engaged! We're interested in your mini session around sunset.";
    const { input, facts } = buildQuoteInputForInquiry({ sessionType: "Couples Session", message, location: "Pier 7", people: "2" });
    expect(facts.basePrices).toEqual([mini.price]);
    // The price card shows the mini even under a draft that states the 90-minute price.
    expect(authoritativeQuote(input, [engagement.price])?.total).toBe(mini.price);
    expect(checkDraftQuote(`Your session total is $${engagement.price}.`, input).breakdown?.total).toBe(mini.price);
    // The longer session may be named as an option without being flagged as an invented price.
    expect(facts.informationalPrices).toEqual([engagement.price]);

    // "Something shorter" names no package: both stay on offer, as before.
    expect(buildPricingFacts({ sessionType: "Engagement", message: "do you have something shorter?" }).basePrices)
      .toEqual([engagement.price, mini.price]);
  });

  it("matches the extension's flat rates", () => {
    expect(pixieset.flatRates.couples).toBe(couples.packages["1hr"].price);
    expect(pixieset.flatRates.engagement).toBe(couples.packages.engagement.price);
    expect(pixieset.flatRates.proposal).toBe(couples.packages.proposal.price);
  });

  it("states the add-on prices the FAQ names from the catalog", () => {
    const text = faqText(COUPLES_FAQ);
    expect(text).toContain(`($${couples.addOns.extraOutfit.price})`);
    expect(text).toContain(`($${couples.addOns.extraLocation.price})`);
    const facts = buildPricingFacts({ sessionType: "Couples", message: "" });
    for (const addOn of [couples.addOns.extraOutfit, couples.addOns.extraLocation, couples.addOns.extra30Minutes, couples.addOns.expedited]) {
      expect(facts.addOnPrices).toContain(addOn.price);
    }
  });
});

describe("family and maternity packages", () => {
  const families = PRICING_CATALOG.families;
  const maternity = PRICING_CATALOG.maternity;

  it("price the two family sessions the same everywhere", () => {
    const facts = buildPricingFacts({ sessionType: "Family Session", message: "" });
    expect(facts.basePrices).toEqual([families.packages.standard.price, families.packages.extended.price]);
    expect(pixieset.flatRates.family).toBe(families.packages.standard.price);
    expect(pixieset.flatRates["extended-family"]).toBe(families.packages.extended.price);
    expect(faqText(GENERAL_FAQ)).toContain(`family sessions at $${families.packages.standard.price}`);
    expect(resolveContractPricing(
      { sessionType: "Family Session", school: null, location: "Golden Gate Park", message: "" },
      { ...NO_PRICE, sessionPrice: families.packages.standard.price },
    )).toMatchObject({ status: "ok", total: families.packages.standard.price });
  });

  it("derive the family add-on text and the AI's list from the same numbers", () => {
    const facts = buildPricingFacts({ sessionType: "Family Session", message: "" });
    expect(facts.addOnPrices).toEqual(addOnPriceValues(families.addOns));
    expect(facts.lines.join(" ")).toContain(families.addOns.extendedFamily.displayPrice);
    expect(faqText(FAMILY_FAQ)).toContain(families.addOns.extendedFamily.displayPrice);
    expect(faqText(FAMILY_FAQ)).toContain(families.addOns.expedited.displayPrice);
    expect(families.addOns.expedited.displayPrice).toBe(`$${families.addOns.expedited.price}`);
  });

  it("price maternity as one package everywhere", () => {
    expect(buildPricingFacts({ sessionType: "Maternity Session", message: "" }).basePrices).toEqual([maternity.price]);
    expect(pixieset.flatRates.maternity).toBe(maternity.price);
    expect(faqText(GENERAL_FAQ)).toContain(`maternity sessions are $${maternity.price}`);
    expect(resolveContractPricing(
      { sessionType: "Maternity Session", school: null, location: "Golden Gate Park", message: "" },
      { ...NO_PRICE, sessionPrice: maternity.price },
    )).toMatchObject({ status: "ok", total: maternity.price });
    expect(pixieset.flatRates.elopement).toBe(PRICING_CATALOG.elopement.startingPrice);
  });
});

describe("Draft AI against the rate card", () => {
  const generate = (reply: string, overrides: Parameters<typeof inquiry>[0]) => generateDraft({
    inquiry: inquiry(overrides), messages: [], availability: AVAILABILITY,
    threadLoaded: true, now: NOW, rules: [], threadText: null,
  }, fakeCaller(reply));

  it("corrects a draft quoting $70 SJSU travel to the approved $75 server-side", async () => {
    const result = await generate(
      "Hi Sarah,\n\nMy 1-hour sessions are $425, plus a $70 travel fee for SJSU, so $495 total",
      { school: SJSU, people: 1 },
    );
    expect(result.draft).toContain(`$${SJSU_FEE} travel fee for SJSU, so $${grad.packages.standard.price + SJSU_FEE} total`);
    expect(result.pricing.corrections.map((c) => c.expected)).toEqual([SJSU_FEE, grad.packages.standard.price + SJSU_FEE]);
    expect(result.validation.factsVerified).toBe(true);
  });

  it("flags a custom quote for an unrouted location instead of inventing a fee", async () => {
    const draft = "Hi Sarah,\n\nA couples session is $450, plus a $90 travel fee for Point Reyes, so $540 total";
    const result = await generate(draft, { sessionType: "Couples", school: null, location: "Point Reyes" });
    expect(result.draft).toBe(draft);
    expect(result.pricing.corrections).toEqual([]);
    expect(result.validation.issues.map((i) => i.type)).toContain("pricing_mismatch");
    expect(result.context.warnings.map((w) => w.code)).toContain("travel_unverified");
    expect(result.validation.factsVerified).toBe(false);
  });

  it("asks for confirmation when there is no pricing record for the session", () => {
    const context = buildEmailContext({
      inquiry: inquiry({ sessionType: "Headshots", message: "I need a headshot for LinkedIn" }),
      messages: [], availability: AVAILABILITY, threadLoaded: true, now: NOW,
    });
    expect(context.pricing.verified).toBe(false);
    expect(context.pricing.needsManualQuote).toMatch(/do not quote a price/i);
    expect(context.warnings).toContainEqual(expect.objectContaining({ code: "pricing_unverified", severity: "high" }));
    const result = validateEmailDraft("Hi Sarah,\n\nHeadshots are $200", context);
    expect(result.issues.map((i) => i.type)).toContain("unsupported_price");
    expect(result.needsReview).toBe(true);
    expect(authoritativeQuote(buildQuoteInputForInquiry({ sessionType: "Headshots", message: "" }).input)).toBeNull();
    expect(resolveContractPricing({ sessionType: "Headshots", school: null, location: null, message: "" }, NO_PRICE))
      .toMatchObject({ status: "review", reason: expect.stringMatching(/No agreed price/) });
  });
});
