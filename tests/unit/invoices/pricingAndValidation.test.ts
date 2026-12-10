// A native invoice is priced by the same booking resolver the Pixieset
// extension fills from, and cannot be issued while it carries any of the
// mistakes the Pixieset invoices in the brief showed: a package at the wrong
// price, a travel fee for a different place than the session, an outfit
// count read as "additional" when it was a total, and a line with no name.

import { describe, expect, it } from "vitest";
import { buildInvoiceDraft } from "@/lib/invoiceDraft/build";
import { NO_FACTS, type InvoiceInquiry, type SessionFacts } from "@/lib/invoiceDraft/types";
import { blankInvoice, invoiceFromDraft, TRAVEL_ITEM_NAME } from "@/lib/invoices/fromDraft";
import { computeInvoiceTotals } from "@/lib/invoices/money";
import { additionalCount } from "@/lib/invoices/rateCard";
import { additionalFromText, addOnNamesFromInquiry, requestedAddOns } from "@/lib/invoices/requestedAddOns";
import { scheduleTotalCents } from "@/lib/invoices/schedule";
import type { InvoiceContent, InvoiceItemInput } from "@/lib/invoices/types";
import { checkInvoice } from "@/lib/invoices/validate";

const TODAY = "2027-03-10";
const email = (facts: Partial<SessionFacts>): SessionFacts => ({ ...NO_FACTS, source: "email", date_status: "confirmed", total_status: "confirmed", ...facts });

const engaged: InvoiceInquiry = {
  id: 9001, name: "Synthetic Client", email: "Synthetic.Client@example.com", school: null, location: "Pier 7",
  people: "2", session_type: "Engagement", message: "Engagement photos at Pier 7.", date_in_mind: "June 12",
};
const graduate: InvoiceInquiry = {
  id: 9002, name: "Test Graduate", email: "grad@example.com", school: "SJSU", location: null,
  people: "2", session_type: "Graduation Portrait", message: "Grad photos for me and my sister, both graduating from SJSU.", date_in_mind: "May 16",
};

const pier7 = () => buildInvoiceDraft(engaged, email({ location: "Pier 7", date: "2027-06-12" }));
const line = (item: Partial<InvoiceItemInput>): InvoiceItemInput => ({ kind: "custom", catalog_key: "", name: "Item", description: "", quantity: 1, unit_cents: 10000, ...item });
const withItems = (content: InvoiceContent, items: InvoiceItemInput[]): InvoiceContent => ({ ...content, items });

describe("invoice from the booking resolver", () => {
  const content = invoiceFromDraft(pier7(), { today: TODAY, retainerDueDays: 2 });

  it("carries the client, service and session the resolver settled", () => {
    expect(content.fields).toMatchObject({
      inquiry_id: 9001, client_name: "Synthetic Client", client_email: "synthetic.client@example.com",
      service_key: "engagement", service_label: "Engagement photography", session_date: "2027-06-12",
      location: "Pier 7, San Francisco", city: "San Francisco", county: "San Francisco County", issue_date: TODAY, review_reasons: [],
    });
  });

  it("prices the package from the catalog and adds no travel line in San Francisco", () => {
    expect(content.items).toHaveLength(1);
    expect(content.items[0]).toMatchObject({ kind: "package", name: "Engagement Session", quantity: 1, unit_cents: 65000 });
    expect(content.items.some((item) => item.kind === "travel")).toBe(false);
  });

  it("keeps the location, date and time out of the line description", () => {
    expect(content.items[0].description).toBe("Engagement photography session. Minimum of 70 edited images delivered within two weeks through an online gallery.");
  });

  it("schedules a 50% retainer and the balance by the session", () => {
    expect(content.schedule).toEqual([
      { kind: "retainer", label: "Initial retainer", amount_cents: 32500, due_date: "2027-03-12" },
      { kind: "balance", label: "Remaining balance", amount_cents: 32500, due_date: "2027-06-12" },
    ]);
  });

  it("passes every check once payment details exist on the invoice", () => {
    expect(checkInvoice(content, TODAY)).toEqual({ blockers: [], warnings: [] });
  });

  it("keeps the resolver's answer as a snapshot", () => {
    expect(content.pricingSnapshot).toMatchObject({ source: "booking_resolver", warnings: [] });
  });

  it("never mentions Pixieset on a native invoice", () => {
    const unconfirmed = invoiceFromDraft(buildInvoiceDraft(engaged, NO_FACTS), { today: TODAY });
    const notes = [...unconfirmed.fields.review_reasons, ...(unconfirmed.pricingSnapshot?.warnings ?? [])];
    expect(notes.join(" ")).toContain("The balance has no due date until you set one.");
    expect(notes.join(" ")).not.toMatch(/pixieset/i);
  });

  it("charges verified travel as its own line, for the place of the session", () => {
    const campus = invoiceFromDraft(buildInvoiceDraft(graduate, email({ location: "SJSU", date: "2027-05-16" })), { today: TODAY });
    const travel = campus.items.filter((item) => item.kind === "travel");
    expect(travel).toHaveLength(1);
    expect(travel[0].name).toBe(TRAVEL_ITEM_NAME);
    expect(travel[0].unit_cents).toBeGreaterThan(0);
    expect(scheduleTotalCents(campus.schedule)).toBe(computeInvoiceTotals(campus.items).totalCents);
    expect(checkInvoice(campus, TODAY).blockers).toEqual([]);
  });

  it("leaves an unsettled price at zero, with no schedule, and blocks the send", () => {
    const draft = pier7();
    const unsettled = { ...draft, reviewReasons: ["The package price is not settled."], pricing: { ...draft.pricing, baseConfirmed: false } };
    const invoice = invoiceFromDraft(unsettled, { today: TODAY });
    expect(invoice.items[0].unit_cents).toBe(0);
    expect(invoice.schedule).toEqual([]);
    const { blockers } = checkInvoice(invoice, TODAY);
    expect(blockers).toContain("Line 1 (Engagement Session) has no price.");
    expect(blockers).toContain("Needs review: The package price is not settled.");
  });
});

describe("outfits and locations: totals are not additional counts", () => {
  it("reads a total as one fewer additional", () => {
    expect(additionalCount(3, 1)).toBe(2);
    expect(additionalCount(1, 1)).toBe(0);
    expect(additionalFromText("We'd like 3 outfits").outfit).toMatchObject({ additional: 2 });
    expect(additionalFromText("two outfits and 2 locations")).toMatchObject({ outfit: { additional: 1 }, location: { additional: 1 } });
    expect(additionalFromText("just one outfit")).toEqual({});
  });

  it("takes the client's own 'additional' at face value", () => {
    expect(additionalFromText("2 additional outfits please").outfit).toMatchObject({ additional: 2 });
    expect(additionalFromText("3 outfits total, so 2 extra outfits").outfit).toMatchObject({ additional: 2 });
    expect(additionalFromText("an extra location").location).toMatchObject({ additional: 1 });
  });

  it("reads the inquiry form's add-on line", () => {
    expect(addOnNamesFromInquiry("Hi!\nAdd-ons: Extra outfit, Rush preview\nThanks")).toEqual(["extra outfit", "rush preview"]);
    const found = requestedAddOns("engagement", "Hi!\nAdd-ons: Extra outfit");
    expect(found.map((add) => [add.line.catalog_key, add.line.quantity, add.line.unit_cents])).toEqual([["extraOutfit", 1, 7500]]);
  });

  it("never adds an add-on the invoice already carries from an agreement", () => {
    expect(requestedAddOns("engagement", "3 outfits", ["extraOutfit"])).toEqual([]);
  });

  it("adds requested add-ons at the rate card price and holds the invoice for review", () => {
    const content = invoiceFromDraft(pier7(), { today: TODAY, inquiryMessage: "Engagement photos at Pier 7. We'd like 3 outfits." });
    const outfit = content.items.find((item) => item.catalog_key === "extraOutfit");
    expect(outfit).toMatchObject({ kind: "add_on", name: "Additional outfit", quantity: 2, unit_cents: 7500 });
    expect(computeInvoiceTotals(content.items).totalCents).toBe(80000);
    expect(scheduleTotalCents(content.schedule)).toBe(80000);
    expect(content.fields.review_reasons).toHaveLength(1);
    expect(checkInvoice(content, TODAY).blockers[0]).toMatch(/^Needs review: Additional outfit × 2/);
  });
});

describe("the mistakes on the Pixieset invoices", () => {
  const good = invoiceFromDraft(pier7(), { today: TODAY });

  it("blocks a travel fee to Berkeley on a session at Pier 7", () => {
    const items = [...good.items, line({ kind: "travel", catalog_key: "Berkeley", name: TRAVEL_ITEM_NAME, description: "Travel to Berkeley", unit_cents: 5000 })];
    const { blockers } = checkInvoice(withItems(good, items), TODAY);
    expect(blockers).toContain("The travel fee is for Berkeley, but the session is at Pier 7, San Francisco (San Francisco). Fix the location or the travel line.");
  });

  it("blocks any travel fee on a San Francisco session, however the line is worded", () => {
    const items = [...good.items, line({ kind: "travel", name: TRAVEL_ITEM_NAME, description: "", unit_cents: 5000 })];
    expect(checkInvoice(withItems(good, items), TODAY).blockers.join(" ")).toMatch(/is in San Francisco, where travel is included/);
  });

  it("allows a travel fee that matches the session's city", () => {
    const berkeley = { ...good, fields: { ...good.fields, location: "UC Berkeley, Berkeley", city: "Berkeley", county: "Alameda County" } };
    const items = [...good.items, line({ kind: "travel", catalog_key: "Berkeley", name: TRAVEL_ITEM_NAME, description: "Travel to Berkeley", unit_cents: 4500 })];
    const check = checkInvoice({ ...withItems(berkeley, items), schedule: [{ kind: "full", label: "Payment in full", amount_cents: 69500, due_date: null }] }, TODAY);
    expect(check.blockers).toEqual([]);
  });

  it("blocks a line with no item name", () => {
    const items = [...good.items, line({ name: "  ", unit_cents: 7500 })];
    expect(checkInvoice(withItems(good, items), TODAY).blockers).toContain("Line 2 has no item name.");
  });

  it("blocks an invalid quantity", () => {
    const items = [line({ ...good.items[0], quantity: 0 }), line({ name: "Prints", quantity: 1.5 })];
    const { blockers } = checkInvoice(withItems(good, items), TODAY);
    expect(blockers).toContain("Line 1 has an invalid quantity.");
    expect(blockers).toContain("Line 2 has an invalid quantity.");
  });

  it("points out a package or add-on priced off the rate card", () => {
    const items = [
      line({ kind: "package", catalog_key: "engagement", name: "Engagement Mini Session", unit_cents: 30000 }),
      line({ kind: "add_on", catalog_key: "extraOutfit", name: "Additional outfit", quantity: 2, unit_cents: 7550 }),
    ];
    const schedule = [{ kind: "full" as const, label: "Payment in full", amount_cents: 45100, due_date: null }];
    const { warnings, blockers } = checkInvoice({ ...withItems(good, items), schedule }, TODAY);
    expect(blockers).toEqual([]);
    expect(warnings).toContain("Engagement Mini Session is $350.00 on the current rate card; this invoice charges $300.00. Keep it only if that price was agreed.");
    expect(warnings).toContain("Additional outfit is $75.00 on the current rate card; this invoice charges $75.50. Keep it only if that price was agreed.");
  });

  it("blocks a schedule that does not add up to the total", () => {
    const items = [...good.items, line({ kind: "add_on", catalog_key: "extraOutfit", name: "Additional outfit", unit_cents: 7500 })];
    expect(checkInvoice(withItems(good, items), TODAY).blockers).toContain("The payment schedule adds up to $650.00, but the invoice total is $725.00.");
  });

  it("blocks discounts larger than the items", () => {
    const items = [...good.items, line({ kind: "discount", name: "Discount", unit_cents: 99900 })];
    expect(checkInvoice(withItems(good, items), TODAY).blockers).toContain("The discounts are larger than the items they apply to.");
  });
});

describe("an invoice started by hand", () => {
  it("cannot be issued until it has a client, a named priced item and a schedule", () => {
    const { blockers } = checkInvoice(blankInvoice(TODAY), TODAY);
    expect(blockers).toEqual([
      "The invoice has no client name.",
      "The invoice has no usable client email address.",
      "Line 1 has no item name.",
      "Line 1 has no price.",
      "The invoice has no total.",
    ]);
  });
});
