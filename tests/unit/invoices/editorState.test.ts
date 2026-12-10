// The editor's rules, without the screen: lines move and vanish without
// mutating anything, the schedule keeps adding up when the total changes,
// and the dashboard's filters mean what their labels say.

import { describe, expect, it } from "vitest";
import {
  centsForPercent, filterCounts, formsDiffer, moveBy, percentOfTotal, presetSchedule, removeAt, replaceAt, scheduleFollowingTotal, totalOf, visibleInvoices, withItems,
  type EditorForm,
} from "@/app/admin/invoices/editorState";
import type { InvoiceSummary } from "@/lib/invoices/adminView";
import { blankInvoice } from "@/lib/invoices/fromDraft";
import { retainerSchedule, scheduleTotalCents } from "@/lib/invoices/schedule";

const line = (name: string, unit_cents: number, kind: "package" | "add_on" | "discount" = "package") => ({ kind, catalog_key: "", name, description: "", quantity: 1, unit_cents });

function form(): EditorForm {
  const blank = blankInvoice("2027-03-10");
  return {
    fields: { ...blank.fields, session_date: "2027-06-12" },
    items: [line("Engagement Session", 65000)],
    schedule: retainerSchedule(65000, { retainerDue: "2027-03-12", balanceDue: "2027-06-12" }),
  };
}

describe("list edits", () => {
  const list = ["a", "b", "c"];
  it("never mutate the list they were given", () => {
    expect(moveBy(list, 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveBy(list, 2, -1)).toEqual(["a", "c", "b"]);
    expect(moveBy(list, 0, -1)).toEqual(list);
    expect(moveBy(list, 2, 1)).toEqual(list);
    expect(removeAt(list, 1)).toEqual(["a", "c"]);
    expect(replaceAt(list, 1, "x")).toEqual(["a", "x", "c"]);
    expect(list).toEqual(["a", "b", "c"]);
  });
});

describe("the schedule follows the total", () => {
  it("re-splits the default 50/50 when a line is added", () => {
    const next = withItems(form(), [...form().items, line("Additional outfit", 7500, "add_on")]);
    expect(totalOf(next)).toBe(72500);
    expect(next.schedule.map((row) => [row.kind, row.amount_cents, row.due_date])).toEqual([
      ["retainer", 36250, "2027-03-12"], ["balance", 36250, "2027-06-12"],
    ]);
  });

  it("puts the difference on the last payment of a schedule set by hand", () => {
    const custom = [{ kind: "retainer" as const, label: "Initial retainer", amount_cents: 20000, due_date: null }, { kind: "balance" as const, label: "Remaining balance", amount_cents: 45000, due_date: null }];
    expect(scheduleFollowingTotal(custom, 65000, 72500).map((row) => row.amount_cents)).toEqual([20000, 52500]);
    expect(scheduleFollowingTotal(custom, 65000, 60000).map((row) => row.amount_cents)).toEqual([20000, 40000]);
  });

  it("leaves a schedule alone when it was already off, or cannot absorb the change", () => {
    const off = [{ kind: "full" as const, label: "Payment in full", amount_cents: 100, due_date: null }];
    expect(scheduleFollowingTotal(off, 65000, 72500)).toEqual(off);
    const custom = [{ kind: "retainer" as const, label: "Initial retainer", amount_cents: 60000, due_date: null }, { kind: "balance" as const, label: "Remaining balance", amount_cents: 5000, due_date: null }];
    expect(scheduleFollowingTotal(custom, 65000, 50000)).toEqual(custom);
  });

  it("follows a discount and a tax rate too", () => {
    const discounted = withItems(form(), [...form().items, line("Returning client", 5000, "discount")]);
    expect(scheduleTotalCents(discounted.schedule)).toBe(60000);
    const taxed = withItems(form(), form().items, 1000);
    expect(totalOf(taxed)).toBe(71500);
    expect(scheduleTotalCents(taxed.schedule)).toBe(71500);
  });

  it("builds presets that add up and keep the chosen dates", () => {
    for (const preset of ["retainer", "full", "two", "three"] as const) {
      expect(scheduleTotalCents(presetSchedule(form(), preset)), preset).toBe(65000);
    }
    expect(presetSchedule(form(), "three").map((row) => row.due_date)).toEqual(["2027-03-12", null, "2027-06-12"]);
    expect(presetSchedule(form(), "full")[0].due_date).toBe("2027-06-12");
  });

  it("knows when the form changed", () => {
    expect(formsDiffer(form(), form())).toBe(false);
    expect(formsDiffer(form(), { ...form(), fields: { ...form().fields, notes: "Thanks" } })).toBe(true);
  });
});

describe("dashboard", () => {
  const row = (over: Partial<InvoiceSummary>): InvoiceSummary => ({
    id: String(over.number), number: 2001, status: "sent", practice: false, clientName: "Ana Synthetic", clientEmail: "ana@example.com", serviceLabel: "Engagement photography",
    sessionDate: null, issueDate: "2027-03-10", dueDate: "2027-03-12", totalCents: 65000, paidCents: 0, outstandingCents: 65000, overdueCents: 0,
    inquiryId: null, unpaid: true, blocked: false, scheduleProblem: false, pendingReports: 0, sentAt: null, lastViewedAt: null, createdAt: "2027-03-10T00:00:00Z", ...over,
  });
  const rows = [
    row({ number: 2001 }),
    row({ number: 2002, status: "overdue", clientName: "Ben Synthetic", clientEmail: "ben@example.com", dueDate: "2027-03-01", overdueCents: 32500 }),
    row({ number: 2003, status: "partially_paid", clientName: "Cy Synthetic", paidCents: 32500, outstandingCents: 32500, unpaid: false, dueDate: "2027-06-12" }),
    row({ number: 2004, status: "draft", clientName: "", clientEmail: "", outstandingCents: 0, unpaid: false, dueDate: null }),
    row({ number: 2005, status: "paid", clientName: "Di Synthetic", paidCents: 65000, outstandingCents: 0, unpaid: false, dueDate: null }),
  ];
  const numbers = (list: InvoiceSummary[]) => list.map((entry) => entry.number);

  it("filters by status, with Unpaid meaning issued and nothing received, late or not", () => {
    expect(numbers(visibleInvoices(rows, "unpaid", "", "newest"))).toEqual([2002, 2001]);
    expect(numbers(visibleInvoices(rows, "overdue", "", "newest"))).toEqual([2002]);
    expect(numbers(visibleInvoices(rows, "draft", "", "newest"))).toEqual([2004]);
    expect(filterCounts(rows)).toMatchObject({ all: 5, unpaid: 2, overdue: 1, paid: 1, partially_paid: 1, draft: 1, void: 0 });
  });

  it("finds invoices with a client payment report waiting, without calling them paid", () => {
    const reported = [...rows, row({ number: 2006, clientName: "Eli Synthetic", pendingReports: 2 })];
    expect(numbers(visibleInvoices(reported, "reported", "", "newest"))).toEqual([2006]);
    expect(filterCounts(reported)).toMatchObject({ reported: 1, unpaid: 3, paid: 1, partially_paid: 1 });
    expect(numbers(visibleInvoices(reported, "unpaid", "", "newest"))).toContain(2006);
    expect(numbers(visibleInvoices(reported, "paid", "", "newest"))).not.toContain(2006);
  });

  it("searches by number, name, email and service", () => {
    expect(numbers(visibleInvoices(rows, "all", "#2003", "newest"))).toEqual([2003]);
    expect(numbers(visibleInvoices(rows, "all", "ben@", "newest"))).toEqual([2002]);
    expect(numbers(visibleInvoices(rows, "all", "  DI syn ", "newest"))).toEqual([2005]);
    expect(visibleInvoices(rows, "all", "engagement", "newest")).toHaveLength(5);
  });

  it("sorts without touching the list it was given", () => {
    expect(numbers(visibleInvoices(rows, "all", "", "due"))).toEqual([2002, 2001, 2003, 2005, 2004]);
    expect(numbers(visibleInvoices(rows, "all", "", "outstanding")).slice(0, 2)).toEqual([2002, 2001]);
    expect(numbers(visibleInvoices(rows, "all", "", "client"))[0]).toBe(2004);
    expect(numbers(rows)).toEqual([2001, 2002, 2003, 2004, 2005]);
  });
});

describe("a payment as a share of the total", () => {
  it("shows the share to two decimals and nothing without a total", () => {
    expect(percentOfTotal(5_000, 10_000)).toBe("50");
    expect(percentOfTotal(3_333, 10_000)).toBe("33.33");
    expect(percentOfTotal(21_250, 42_500)).toBe("50");
    expect(percentOfTotal(5_000, 0)).toBe("");
  });

  it("turns a typed share into whole cents, and ignores anything that is not 0 to 100", () => {
    expect(centsForPercent("50", 42_500)).toBe(21_250);
    expect(centsForPercent("33.33", 10_000)).toBe(3_333);
    expect(centsForPercent("0", 10_000)).toBe(0);
    expect(centsForPercent("100", 10_001)).toBe(10_001);
    for (const typed of ["", " ", "abc", "-5", "101", "Infinity"]) expect(centsForPercent(typed, 10_000)).toBeNull();
  });
});
