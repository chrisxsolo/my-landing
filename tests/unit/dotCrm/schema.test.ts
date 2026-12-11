import { describe, expect, it } from "vitest";
import { confirmedBookingSchema, requestSchema } from "@/lib/dotCrm/schema";
import { booking } from "./fixtures";

describe("confirmed draft boundary", () => {
  it("requires real calendar dates, explicit time and confirmation", () => {
    for (const override of [{ session_date: "2027-02-30" }, { session_time: "5:30" }, { timezone: "Moon/Sea" }, { confirmed: false }, { location: "" }])
      expect(confirmedBookingSchema.safeParse({ ...booking, ...override }).success).toBe(false);
  });
  it("rejects invented totals, inconsistent schedules, and reversed payment order", () => {
    expect(confirmedBookingSchema.safeParse({ ...booking, agreed_total_cents: 43000 }).success).toBe(false);
    expect(confirmedBookingSchema.safeParse({ ...booking, schedule: booking.schedule.slice(0, 1) }).success).toBe(false);
    expect(confirmedBookingSchema.safeParse({ ...booking, schedule: [...booking.schedule].reverse() }).success).toBe(false);
  });
  it("handles an agreed discount and tax in integer cents", () => {
    const input = { ...booking, items: [...booking.items, { kind: "discount", name: "Agreed discount", quantity: 1, unit_cents: 2500 }],
      tax_rate_bps: 500, agreed_total_cents: 42000, schedule: [{ kind: "balance", label: "Full payment", amount_cents: 42000, due_date: "2027-05-16" }] };
    expect(confirmedBookingSchema.parse(input).agreed_total_cents).toBe(42000);
  });
  it("does not accept sending, body overrides, or unexpected keys", () => {
    expect(requestSchema.safeParse({ action: "send" }).success).toBe(false);
    expect(confirmedBookingSchema.safeParse({ ...booking, body: "New legal terms" }).success).toBe(false);
    expect(confirmedBookingSchema.safeParse({ ...booking, items: [{ ...booking.items[0], status: "sent" }] }).success).toBe(false);
  });
  it("rejects combined add-ons too long for a contract variable before saving", () => {
    const items = Array.from({ length: 40 }, () => ({ kind: "add_on", name: "A".repeat(120), quantity: 1, unit_cents: 100 }));
    const result = confirmedBookingSchema.safeParse({ ...booking, items, agreed_total_cents: 4000,
      schedule: [{ kind: "balance", label: "Full payment", amount_cents: 4000, due_date: "2027-05-16" }] });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toContain("Combined add-on");
  });
});
