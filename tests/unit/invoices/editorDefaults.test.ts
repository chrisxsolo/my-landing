import { describe, expect, it } from "vitest";
import { blankInvoice, invoiceFromDraft } from "@/lib/invoices/fromDraft";
import { buildInvoiceDraft } from "@/lib/invoiceDraft/build";
import { NO_FACTS } from "@/lib/invoiceDraft/types";
import { withItems, withFields, editPayment, presetSchedule } from "@/app/admin/invoices/editorState";

const today = "2026-12-10";
const item = { kind: "custom" as const, catalog_key: "", name: "Session", description: "", quantity: 1, unit_cents: 53000 };
const draft = (date: string) => buildInvoiceDraft({ id: 1, name: "Test Client", email: "test@example.com", session_type: "Engagement", location: "Pier 7", message: "", school: null, people: "2", date_in_mind: date }, { ...NO_FACTS, source: "email", date_status: "confirmed", date, location: "Pier 7" });

describe("invoice creation defaults", () => {
  it("defaults the first payment to seven days and the final payment to the session", () => {
    const invoice = invoiceFromDraft(draft("2027-01-23"), { today });
    expect(invoice.schedule.map(row => row.due_date)).toEqual(["2026-12-17", "2027-01-23"]);
    expect(invoice.fields.due_date).toBe("2027-01-23");
  });
  it("keeps a near-term session deadline and makes the retainer due no later than it", () => {
    const invoice = invoiceFromDraft(draft("2026-12-13"), { today, retainerDueDays: 7 });
    expect(invoice.schedule.map(row => row.due_date)).toEqual(["2026-12-13", "2026-12-13"]);
  });
  it("creates two payments when the first price is entered on a blank invoice", () => {
    const form = withItems(blankInvoice(today), [item]);
    expect(form.schedule.map(row => [row.amount_cents, row.due_date])).toEqual([[26500, "2026-12-17"], [26500, null]]);
  });
  it("follows the session date while preserving a manually chosen final deadline", () => {
    const form = withItems(blankInvoice(today), [item]);
    const dated = withFields(form, { session_date: "2027-01-23" });
    expect(dated.fields.due_date).toBe("2027-01-23");
    expect(dated.schedule[1].due_date).toBe("2027-01-23");
    const custom = withFields(dated, { due_date: "2027-01-20" });
    expect(custom.schedule[1].due_date).toBe("2027-01-20");
    expect(withFields(custom, { session_date: "2027-01-24" }).fields.due_date).toBe("2027-01-20");
  });
  it("caps an automatic deposit at a newly selected near-term session and preserves custom dates", () => {
    const form = withItems(blankInvoice(today), [item]);
    expect(withFields(form, { session_date: "2026-12-13" }).schedule[0].due_date).toBe("2026-12-13");
    const custom = { ...form, schedule: editPayment(form, 0, { due_date: "2026-12-11" }) };
    expect(withFields(custom, { session_date: "2026-12-13" }).schedule[0].due_date).toBe("2026-12-11");
  });
  it("preserves a legacy custom final-installment date on session changes", () => {
    const form = withFields(withItems(blankInvoice(today), [item]), { session_date: "2027-01-23" });
    const legacy = { ...form, schedule: editPayment(form, 1, { due_date: "2027-01-20" }) };
    const moved = withFields(legacy, { session_date: "2027-01-24" });
    expect(moved.schedule[1].due_date).toBe("2027-01-20");
    expect(withFields(moved, { due_date: "2027-01-24" }).schedule[1].due_date).toBe("2027-01-24");
  });
  it("balances the final installment when the deposit changes", () => {
    const form = withItems(blankInvoice(today), [item]);
    expect(editPayment(form, 0, { amount_cents: 10000 }).map(row => row.amount_cents)).toEqual([10000, 43000]);
  });
  it("uses the final deadline when switching to a single payment", () => {
    const form = withFields(withItems(blankInvoice(today), [item]), { session_date: "2027-01-23" });
    expect(presetSchedule(form, "full")).toMatchObject([{ amount_cents: 53000, due_date: "2027-01-23" }]);
  });
});
