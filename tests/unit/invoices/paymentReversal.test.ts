import { beforeEach, describe, expect, it, vi } from "vitest";
import { reverseInvoicePayment } from "@/lib/invoices/payments";
import { bookingPaymentEvidence } from "@/lib/invoices/bookingPaymentEvidence";
import { projectConfirmedPayment } from "@/lib/paymentProjection";
import { loadUnprojectedPayments, repairPayments } from "@/lib/paymentProjectionRepair";
import { revertBookingWithoutPayments } from "@/lib/paymentVoid";
import { fakeSupabase, type FakeOptions } from "../support/fakeSupabase";

const portal = vi.hoisted(() => vi.fn(async () => "updated"));
vi.mock("@/lib/adminPortalSessionUpsert", () => ({ advancePortalSessionForDeposit: portal }));

const INVOICE = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const AT = "2026-12-10T12:00:00.000Z";
const payment = (id: number, cents: number, invoiceId: string | null = INVOICE) => ({
  id, invoice_id: invoiceId, inquiry_id: 7, status: "active", amount_cents: cents,
  client_name: "Test Client", client_email: "test@example.com", amount: `$${cents / 100}`,
  method: "Zelle", payment_type: "deposit_1", paid_at: AT, session_date: "2027-06-01", fingerprint: `payment-${id}`,
});

function setup(options: FakeOptions = {}) {
  const payments = [payment(1, 10000), payment(2, 15000)];
  const fake = fakeSupabase({
    payments,
    invoices: [{ id: INVOICE, status: "sent" }],
    invoice_schedule: [{ invoice_id: INVOICE, position: 1, amount_cents: 25000 }],
    inquiries: [{ id: 7, status: "booked", name: "Test Client", email: "test@example.com", payment_status: "paid", booking_confirmed: true, deposit_paid_at: AT }],
  }, { ...options, rpc: {
    reverse_invoice_payment: () => { payments[1].status = "voided"; return { inquiry_id: 7 }; },
  } });
  return fake;
}

beforeEach(() => { portal.mockClear(); });

describe("invoice retainer reversals", () => {
  it("returns the booking to unpaid when a reversal takes its retainer below the required amount", async () => {
    const db = setup();
    expect(await reverseInvoicePayment(db.client, INVOICE, 2, "Recorded twice")).toEqual({ bookingReverted: true });
    expect(db.tables.inquiries[0]).toMatchObject({ payment_status: "unpaid", booking_confirmed: false, deposit_paid_at: null });
    expect(db.tables.payments).toMatchObject([{ status: "active", amount_cents: 10000 }, { status: "voided" }]);
  });

  it("does not re-confirm an underfunded retainer through payment repair", async () => {
    const db = setup();
    await reverseInvoicePayment(db.client, INVOICE, 2, "Recorded twice");
    expect(await repairPayments(db.client, [1], AT)).toMatchObject({ repaired: 0, incomplete: [] });
    expect(db.tables.inquiries[0]).toMatchObject({ payment_status: "unpaid", booking_confirmed: false });
    expect(portal).not.toHaveBeenCalled();
    expect(db.tables.availability ?? []).toEqual([]);
  });

  it("does not advertise an intentionally underfunded retainer as a broken payment projection", async () => {
    const db = setup();
    await reverseInvoicePayment(db.client, INVOICE, 2, "Recorded twice");
    expect(await loadUnprojectedPayments(db.client)).toEqual([]);
  });

  it("keeps other bookings eligible for repair in a mixed batch", async () => {
    const db = setup();
    await reverseInvoicePayment(db.client, INVOICE, 2, "Recorded twice");
    db.tables.payments.push({ ...payment(3, 5000, null), inquiry_id: 8 });
    db.tables.inquiries.push({ id: 8, status: "responded", payment_status: "unpaid", deposit_paid_at: null });
    expect(await loadUnprojectedPayments(db.client)).toEqual([expect.objectContaining({ inquiryId: 8, paymentId: 3 })]);
  });

  it("counts payments beyond the database page limit before deciding a retainer is short", async () => {
    const db = setup({ serverCap: 500 });
    db.tables.payments = Array.from({ length: 501 }, (_, index) => payment(index + 1, 50));
    db.tables.invoice_schedule[0].amount_cents = 25025;
    expect(await bookingPaymentEvidence(db.client, 7)).toBe("covered");
  });

  it("keeps booking confirmation when the remaining payments still cover the retainer", async () => {
    const db = setup();
    db.tables.payments.push(payment(3, 15000));
    expect(await reverseInvoicePayment(db.client, INVOICE, 2, "Recorded twice")).toEqual({ bookingReverted: false });
    expect(db.tables.inquiries[0].payment_status).toBe("paid");
  });

  it("preserves a payment outside the invoice as independent booking evidence", async () => {
    const db = setup();
    db.tables.payments.push(payment(3, 5000, null));
    expect(await reverseInvoicePayment(db.client, INVOICE, 2, "Recorded twice")).toEqual({ bookingReverted: false });
    expect(db.tables.inquiries[0].payment_status).toBe("paid");
  });

  it("preserves a covered retainer on another invoice for the same booking", async () => {
    const db = setup();
    db.tables.payments.push(payment(3, 5000, OTHER));
    db.tables.invoices.push({ id: OTHER, status: "sent" });
    db.tables.invoice_schedule.push({ invoice_id: OTHER, position: 1, amount_cents: 5000 });
    expect(await reverseInvoicePayment(db.client, INVOICE, 2, "Recorded twice")).toEqual({ bookingReverted: false });
  });

  it.each([{ schedule: [] }, { schedule: [{ invoice_id: INVOICE, position: 1, amount_cents: 0 }] }])("keeps prior behavior for an absent or zero first installment: %j", async ({ schedule }) => {
    const db = setup();
    db.tables.invoice_schedule = schedule;
    expect(await reverseInvoicePayment(db.client, INVOICE, 2, "Recorded twice")).toEqual({ bookingReverted: false });
  });

  it("leaves cancelled bookings untouched", async () => {
    const db = setup();
    db.tables.inquiries[0].status = "cancelled";
    db.tables.payments = [];
    const before = { ...db.tables.inquiries[0] };
    expect(await revertBookingWithoutPayments(db.client, 7)).toBe(false);
    expect(db.tables.inquiries[0]).toEqual(before);
  });

  it("does not report a reverted booking if it was cancelled before the update committed", async () => {
    const db = setup({ beforeWrite: (table) => {
      if (table === "inquiries") db.tables.inquiries[0].status = "cancelled";
    } });
    expect(await reverseInvoicePayment(db.client, INVOICE, 2, "Recorded twice")).toEqual({ bookingReverted: false });
    expect(db.tables.inquiries[0]).toMatchObject({ status: "cancelled", payment_status: "paid" });
  });

  it("does not clear confirmation if the invoice schedule cannot be checked", async () => {
    const db = setup({ failRead: { table: "invoice_schedule" } });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await reverseInvoicePayment(db.client, INVOICE, 2, "Recorded twice")).toEqual({ bookingReverted: false });
    expect(db.tables.inquiries[0].payment_status).toBe("paid");
    log.mockRestore();
  });

  it("still projects covered invoice retainers", async () => {
    const db = setup();
    db.tables.inquiries[0].payment_status = "unpaid";
    expect(await projectConfirmedPayment(db.client, payment(2, 15000), AT)).toMatchObject({ failed: [] });
    expect(db.tables.inquiries[0].payment_status).toBe("paid");
    expect(portal).toHaveBeenCalledOnce();
  });
});
