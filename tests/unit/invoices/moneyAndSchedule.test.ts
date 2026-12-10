// Invoice arithmetic is integer cents end to end, a schedule always adds up
// to its total, and money received fills the schedule in order.

import { describe, expect, it } from "vitest";
import { computeInvoiceTotals, formatCents, parseMoneyToCents } from "@/lib/invoices/money";
import {
  allocatePayments, evenInstallments, fullPaymentSchedule, nextPaymentDue, rebalanceSchedule, retainerSchedule,
  scheduleDifferenceCents, scheduleTotalCents,
} from "@/lib/invoices/schedule";
import { invoiceStanding, isUnpaid } from "@/lib/invoices/status";

const TODAY = "2027-03-10";

describe("money", () => {
  it("prints cents as dollars", () => {
    expect(formatCents(21250)).toBe("$212.50");
    expect(formatCents(123456789)).toBe("$1,234,567.89");
    expect(formatCents(-500)).toBe("-$5.00");
    expect(formatCents(0)).toBe("$0.00");
  });

  it("reads typed amounts without floating point", () => {
    expect(parseMoneyToCents("$1,250")).toBe(125000);
    expect(parseMoneyToCents("212.5")).toBe(21250);
    expect(parseMoneyToCents("75.50")).toBe(7550);
    expect(parseMoneyToCents("0.07")).toBe(7);
    expect(parseMoneyToCents("19.99")).toBe(1999);
  });

  it("refuses anything that is not a plain amount", () => {
    for (const bad of ["", "abc", "12.345", "1e3", "-5", "5-", "1,2.3.4", "999999999"]) {
      expect(parseMoneyToCents(bad), bad).toBeNull();
    }
  });

  it("totals lines, discounts and tax", () => {
    const lines = [
      { kind: "package", quantity: 1, unit_cents: 35000 },
      { kind: "add_on", quantity: 2, unit_cents: 7500 },
      { kind: "discount", quantity: 1, unit_cents: 2500 },
    ];
    expect(computeInvoiceTotals(lines)).toEqual({ subtotalCents: 50000, discountCents: 2500, taxCents: 0, totalCents: 47500 });
    expect(computeInvoiceTotals(lines, 925)).toMatchObject({ taxCents: 4394, totalCents: 51894 });
  });
});

describe("payment schedules", () => {
  it("splits 50/50 by default and gives the odd cent to the retainer", () => {
    const schedule = retainerSchedule(42500, { retainerDue: "2027-03-12", balanceDue: "2027-05-16" });
    expect(schedule.map((line) => [line.kind, line.amount_cents, line.due_date])).toEqual([
      ["retainer", 21250, "2027-03-12"], ["balance", 21250, "2027-05-16"],
    ]);
    const odd = retainerSchedule(42501, { retainerDue: null, balanceDue: null });
    expect(odd.map((line) => line.amount_cents)).toEqual([21251, 21250]);
    expect(scheduleTotalCents(odd)).toBe(42501);
  });

  it("supports other retainer percentages and a single payment", () => {
    expect(retainerSchedule(100000, { retainerDue: null, balanceDue: null }, 30).map((line) => line.amount_cents)).toEqual([30000, 70000]);
    expect(retainerSchedule(100000, { retainerDue: "2027-04-01", balanceDue: null }, 100)).toEqual(fullPaymentSchedule(100000, "2027-04-01"));
    expect(retainerSchedule(0, { retainerDue: null, balanceDue: null })).toEqual([]);
  });

  it("makes even installments that always add up", () => {
    for (const [total, count] of [[100000, 3], [42501, 4], [7, 3], [1, 2]] as const) {
      expect(scheduleTotalCents(evenInstallments(total, count)), `${total}/${count}`).toBe(total);
    }
    expect(evenInstallments(100000, 3).map((line) => line.amount_cents)).toEqual([33334, 33333, 33333]);
  });

  it("reports and absorbs a difference from the total", () => {
    const schedule = retainerSchedule(42500, { retainerDue: null, balanceDue: null });
    expect(scheduleDifferenceCents(schedule, 42500)).toBe(0);
    expect(scheduleDifferenceCents(schedule, 50000)).toBe(-7500);
    expect(rebalanceSchedule(schedule, 50000)?.map((line) => line.amount_cents)).toEqual([21250, 28750]);
    expect(rebalanceSchedule(schedule, 20000)).toBeNull();
    expect(rebalanceSchedule([], 20000)).toBeNull();
  });
});

describe("spreading payments across a schedule", () => {
  const schedule = retainerSchedule(42500, { retainerDue: "2027-03-01", balanceDue: "2027-05-16" });

  it("marks a late unpaid retainer overdue", () => {
    const [retainer, balance] = allocatePayments(schedule, [], TODAY);
    expect(retainer).toMatchObject({ status: "overdue", remainingCents: 21250, receivedOn: null });
    expect(balance.status).toBe("unpaid");
  });

  it("fills in order, so a partial payment lands on the retainer", () => {
    const states = allocatePayments(schedule, [{ amount_cents: 10000, paid_at: "2027-03-05T18:00:00Z" }], "2027-02-27");
    expect(states[0]).toMatchObject({ status: "partially_paid", paidCents: 10000, remainingCents: 11250 });
    expect(nextPaymentDue(states)?.label).toBe("Initial retainer");
  });

  it("carries an early or oversized payment into the balance", () => {
    const states = allocatePayments(schedule, [{ amount_cents: 30000, paid_at: "2027-03-02" }], TODAY);
    expect(states.map((line) => [line.status, line.paidCents])).toEqual([["paid", 21250], ["partially_paid", 8750]]);
    expect(states[0].receivedOn).toBe("2027-03-02");
  });

  it("uses payments oldest first whatever order they arrive in", () => {
    const states = allocatePayments(schedule, [
      { amount_cents: 21250, paid_at: "2027-05-10" }, { amount_cents: 21250, paid_at: "2027-03-02" },
    ], TODAY);
    expect(states.map((line) => [line.status, line.receivedOn])).toEqual([["paid", "2027-03-02"], ["paid", "2027-05-10"]]);
    expect(nextPaymentDue(states)).toBeNull();
  });
});

describe("invoice standing", () => {
  const schedule = retainerSchedule(42500, { retainerDue: "2027-03-12", balanceDue: "2027-05-16" });
  const sent = { status: "sent" as const, total_cents: 42500, first_viewed_at: null, due_date: "2027-05-16" };
  const pay = (amount: number, day = "2027-03-09") => ({ amount_cents: amount, paid_at: day });

  it("moves sent → viewed → partially paid → paid", () => {
    expect(invoiceStanding(sent, schedule, [], TODAY)).toMatchObject({ display: "sent", client: "unpaid", outstandingCents: 42500 });
    expect(invoiceStanding({ ...sent, first_viewed_at: "2027-03-09T10:00:00Z" }, schedule, [], TODAY).display).toBe("viewed");
    expect(invoiceStanding(sent, schedule, [pay(21250)], TODAY)).toMatchObject({ display: "partially_paid", paidCents: 21250, outstandingCents: 21250 });
    expect(invoiceStanding(sent, schedule, [pay(21250), pay(21250, "2027-05-01")], TODAY)).toMatchObject({ display: "paid", client: "paid", outstandingCents: 0, next: null });
  });

  it("is overdue only for the part whose due date has passed", () => {
    const standing = invoiceStanding(sent, schedule, [], "2027-03-20");
    expect(standing).toMatchObject({ display: "overdue", client: "overdue", overdueCents: 21250 });
    expect(invoiceStanding(sent, schedule, [pay(21250)], "2027-03-20").display).toBe("partially_paid");
  });

  it("never shows a draft or a void invoice as owing or late", () => {
    expect(invoiceStanding({ ...sent, status: "draft" }, schedule, [], "2028-01-01")).toMatchObject({ display: "draft", overdueCents: 0 });
    expect(invoiceStanding({ ...sent, status: "void" }, schedule, [], "2028-01-01")).toMatchObject({ display: "void", client: "void" });
  });

  it("reports credit when more than the total was recorded", () => {
    expect(invoiceStanding(sent, schedule, [pay(50000)], TODAY)).toMatchObject({ display: "paid", outstandingCents: 0, creditCents: 7500 });
  });

  it("counts an invoice as unpaid only when issued with nothing received", () => {
    expect(isUnpaid(invoiceStanding(sent, schedule, [], TODAY), "sent")).toBe(true);
    expect(isUnpaid(invoiceStanding(sent, schedule, [pay(100)], TODAY), "sent")).toBe(false);
    expect(isUnpaid(invoiceStanding({ ...sent, status: "draft" }, schedule, [], TODAY), "draft")).toBe(false);
  });
});

// What the client is asked for comes from one place. "No next installment"
// is not the same as "paid": only a zero balance on a real total is settled.
describe("settlement", () => {
  const half = retainerSchedule(50000, { retainerDue: "2027-03-12", balanceDue: "2027-05-16" });
  const invoice = (over: Partial<Parameters<typeof invoiceStanding>[0]> = {}) => ({ status: "sent" as const, total_cents: 50000, first_viewed_at: null, due_date: null, ...over });
  const pay = (amount: number, day = "2027-03-09") => ({ amount_cents: amount, paid_at: day });

  it("asks for the next installment, not the whole invoice", () => {
    expect(invoiceStanding(invoice(), half, [], TODAY)).toMatchObject({ settlement: "payment_due", dueNowCents: 25000, outstandingCents: 50000 });
    expect(invoiceStanding(invoice(), half, [pay(25000)], TODAY)).toMatchObject({ settlement: "payment_due", dueNowCents: 25000, outstandingCents: 25000 });
    expect(invoiceStanding(invoice(), half, [pay(10000)], TODAY)).toMatchObject({ settlement: "payment_due", dueNowCents: 15000, outstandingCents: 40000 });
  });

  it("keeps a custom retainer as agreed", () => {
    const custom = [
      { kind: "retainer" as const, label: "Retainer", amount_cents: 10000, due_date: null },
      { kind: "balance" as const, label: "Balance", amount_cents: 40000, due_date: "2027-05-16" },
    ];
    expect(invoiceStanding(invoice(), custom, [], TODAY).dueNowCents).toBe(10000);
    expect(invoiceStanding(invoice(), custom, [pay(10000)], TODAY).dueNowCents).toBe(40000);
  });

  it("gives the odd cent of a 50% split to the retainer and still adds up", () => {
    const odd = retainerSchedule(50001, { retainerDue: null, balanceDue: null });
    const first = invoiceStanding(invoice({ total_cents: 50001 }), odd, [], TODAY);
    const second = invoiceStanding(invoice({ total_cents: 50001 }), odd, [pay(first.dueNowCents)], TODAY);
    expect(first.dueNowCents + second.dueNowCents).toBe(50001);
    expect(first.dueNowCents).toBe(25001);
  });

  it("never asks for more than the balance", () => {
    // A draft whose total was lowered after its schedule was set.
    const standing = invoiceStanding(invoice({ status: "draft", total_cents: 20000 }), half, [], TODAY);
    expect(standing).toMatchObject({ settlement: "payment_due", dueNowCents: 20000, outstandingCents: 20000 });
  });

  it("does not call a balance with no schedule paid", () => {
    for (const status of ["draft", "sent"] as const) {
      const standing = invoiceStanding(invoice({ status }), [], [], TODAY);
      expect(standing, status).toMatchObject({ settlement: "schedule_missing", dueNowCents: 0, outstandingCents: 50000, next: null, paidCents: 0 });
      expect(standing.client, status).toBe("unpaid");
    }
  });

  it("flags a schedule that runs out before the balance does", () => {
    const short = [{ kind: "retainer" as const, label: "Retainer", amount_cents: 25000, due_date: null }];
    expect(invoiceStanding(invoice(), short, [pay(25000)], TODAY)).toMatchObject({ settlement: "schedule_missing", outstandingCents: 25000, dueNowCents: 0 });
  });

  it("is settled only when a real total has been received", () => {
    expect(invoiceStanding(invoice(), half, [pay(25000), pay(25000, "2027-05-01")], TODAY)).toMatchObject({ settlement: "settled", dueNowCents: 0, client: "paid" });
    expect(invoiceStanding(invoice(), half, [pay(60000)], TODAY)).toMatchObject({ settlement: "settled", creditCents: 10000 });
  });

  it("calls a zero total nothing due, never paid", () => {
    for (const status of ["draft", "sent"] as const) {
      const standing = invoiceStanding(invoice({ status, total_cents: 0 }), [], [], TODAY);
      expect(standing, status).toMatchObject({ settlement: "nothing_due", dueNowCents: 0, paidCents: 0 });
      expect(standing.display, status).not.toBe("paid");
    }
  });

  it("keeps a void invoice cancelled whatever it held", () => {
    expect(invoiceStanding(invoice({ status: "void" }), half, [], "2028-01-01")).toMatchObject({ settlement: "void", dueNowCents: 0, client: "void" });
  });

  it("stays payable while overdue", () => {
    expect(invoiceStanding(invoice(), half, [], "2027-04-01")).toMatchObject({ settlement: "payment_due", client: "overdue", dueNowCents: 25000 });
  });
});
