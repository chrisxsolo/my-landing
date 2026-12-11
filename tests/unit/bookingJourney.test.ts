import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mintDocumentToken } from "@/lib/invoices/accessToken";
import { resolveBookingInvoice } from "@/lib/bookingJourney/access";
import { bookingState } from "@/lib/bookingJourney/state";
import { invoiceStanding } from "@/lib/invoices/status";
import { loadInvoiceRecord } from "@/lib/invoices/store";
vi.mock("@/lib/invoices/store", () => ({ loadInvoiceRecord: vi.fn() }));
const id = "11111111-1111-4111-8111-111111111111";
const db = {} as SupabaseClient;
const invoice = { id, link_version: 2, status: "sent", is_practice: false, link_expires_at: "2027-01-01T00:00:00Z" };
const now = new Date("2026-12-10T00:00:00Z");
beforeEach(() => { process.env.CLIENT_LINK_SECRET = "synthetic-journey-test"; vi.mocked(loadInvoiceRecord).mockResolvedValue({ invoice } as never); });
describe("booking private access", () => {
  it("accepts only the current booking scope and version", async () => {
    expect((await resolveBookingInvoice(db, mintDocumentToken("booking", id, 2), false, now)).access).toBe("granted");
    expect((await resolveBookingInvoice(db, mintDocumentToken("invoice", id, 2), false, now)).access).toBe("denied");
    expect((await resolveBookingInvoice(db, mintDocumentToken("booking", id, 1), false, now)).access).toBe("denied");
  });
  it.each([{ status: "draft" }, { status: "void" }, { is_practice: true }])("refuses unavailable bookings %j", async change => {
    vi.mocked(loadInvoiceRecord).mockResolvedValue({ invoice: { ...invoice, ...change } } as never);
    expect((await resolveBookingInvoice(db, mintDocumentToken("booking", id, 2), true, now)).access).toBe("denied");
  });
  it("enforces expiry for clients while allowing identified photographer preview", async () => {
    vi.mocked(loadInvoiceRecord).mockResolvedValue({ invoice: { ...invoice, link_expires_at: now.toISOString() } } as never);
    expect((await resolveBookingInvoice(db, mintDocumentToken("booking", id, 2), false, now)).access).toBe("expired");
    expect((await resolveBookingInvoice(db, mintDocumentToken("booking", id, 2), true, now)).access).toBe("granted");
  });
});
const schedule = [{ kind: "retainer" as const, label: "Retainer", amount_cents: 15000, due_date: "2026-12-10" }, { kind: "balance" as const, label: "Balance", amount_cents: 15000, due_date: "2027-01-10" }];
const standing = (paid: number) => invoiceStanding({ status: "sent", total_cents: 30000, first_viewed_at: null, due_date: "2027-01-10" }, schedule, paid ? [{ amount_cents: paid, paid_at: "2026-12-10" }] : [], "2026-12-10");
describe("authoritative booking progress", () => {
  it("never confirms a reported or partial retainer", () => {
    expect(bookingState(standing(0), "completed", true, true).step).toBe("pending");
    expect(bookingState(standing(10000), "completed", false, true).step).toBe("payment");
  });
  it("requires the agreement and booking evidence before saying confirmed", () => {
    expect(bookingState(standing(15000), "awaiting_signature", false, true).step).toBe("contract");
    expect(bookingState(standing(15000), "signature_received", false, true).step).toBe("waiting");
    expect(bookingState(standing(15000), "completed", false, false).title).not.toContain("confirmed");
    expect(bookingState(standing(15000), "completed", false, true).title).toBe("Your booking is confirmed");
  });
});
