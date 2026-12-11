import { describe, expect, it } from "vitest";
import { BUNDLE_PACKAGES } from "@/lib/bookingBundles/catalog";
import { answerProblem, answersSchema, bundleSchema, type BundleReview } from "@/lib/bookingBundles/schema";
import { validateReview } from "@/lib/bookingBundles/review";
import { blankInvoice } from "@/lib/invoices/fromDraft";
import { BUILTIN_PRESETS } from "@/lib/galleries/presetCatalog";
import { PRICING_CATALOG } from "@/lib/pricingCatalog";

const bundle = {
  name: "Sample graduation", package_key: "graduation:mini", template_id: "11111111-1111-4111-8111-111111111111",
  retainer_percent: 50, retainer_due_days: 7, balance_days_before: 0, prep_subject: "Your session", prep_message: "Bring your cap.",
  questions: [{ id: "q1", label: "Your preferred location?", required: true }], gallery_settings: BUILTIN_PRESETS[0].settings,
};
function review(): BundleReview {
  return {
    bundle,
    invoice: { ...blankInvoice("2027-02-01"), fields: { ...blankInvoice("2027-02-01").fields, inquiry_id: 7, client_name: "Sample Client", client_email: "sample@example.com" },
      items: [{ kind: "package", name: "Sample", description: "", catalog_key: "sample", quantity: 1, unit_cents: 32500 }],
      schedule: [{ kind: "retainer", label: "Retainer", amount_cents: 16250, due_date: "2027-02-08" }, { kind: "balance", label: "Balance", amount_cents: 16250, due_date: "2027-05-01" }] },
    contract: { inquiry_id: 7, invoice_id: null, template_id: bundle.template_id, template_version: 1, title: "Sample agreement", body: "Agreement", variables: {},
      client_name: "Sample Client", client_email: "sample@example.com", service_key: "graduation", service_label: "Graduation", session_date: null, sign_by: null, countersign_required: true, review_reasons: [] },
  };
}
describe("reusable booking bundles", () => {
  it("reads prices from the current catalog and excludes hand-quoted services", () => {
    expect(BUNDLE_PACKAGES.find((p) => p.key === "graduation:mini")?.cents).toBe(PRICING_CATALOG.graduation.packages.mini.price * 100);
    expect(BUNDLE_PACKAGES.some((p) => p.service === "elopement")).toBe(false);
    expect(new Set(BUNDLE_PACKAGES.map((p) => p.key)).size).toBe(BUNDLE_PACKAGES.length);
  });
  it("accepts a complete preset, but prevents duplicate question IDs and arbitrary configuration", () => {
    expect(bundleSchema.safeParse(bundle).success).toBe(true);
    expect(bundleSchema.safeParse({ ...bundle, questions: [...bundle.questions, ...bundle.questions] }).success).toBe(false);
    expect(bundleSchema.safeParse({ ...bundle, auto_send: true }).success).toBe(false);
    expect(bundleSchema.safeParse({ ...bundle, prep_subject: "Subject\r\nBcc: other@example.com" }).success).toBe(false);
  });
  it("enforces exact schedule totals and one shared booking and client", () => {
    const good = review(); expect(() => validateReview(good)).not.toThrow();
    expect(() => validateReview({ ...good, invoice: { ...good.invoice, schedule: good.invoice.schedule.slice(0, 1) } })).toThrow(/schedule/);
    expect(() => validateReview({ ...good, contract: { ...good.contract, inquiry_id: 8 } })).toThrow(/same booking/);
    expect(() => validateReview({ ...good, contract: { ...good.contract, client_email: "other@example.com" } })).toThrow(/clients must match/);
  });
  it("validates required answers and rejects unknown question keys", () => {
    expect(answerProblem(bundle.questions, {})).toContain("preferred location");
    expect(answerProblem(bundle.questions, { q1: "Campus", hidden: "extra" })).toContain("changed");
    expect(answerProblem(bundle.questions, { q1: "Campus" })).toBeNull();
    expect(answersSchema.safeParse({ expected_revision: 1, answers: { q1: "a".repeat(2001) } }).success).toBe(false);
    expect(answersSchema.safeParse({ expected_revision: 1, answers: { q1: "Campus" }, invoice_id: "other" }).success).toBe(false);
  });
});
