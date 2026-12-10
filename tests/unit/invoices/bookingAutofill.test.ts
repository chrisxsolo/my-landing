import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildInvoiceDraft } from "@/lib/invoiceDraft/build";
import { NO_FACTS } from "@/lib/invoiceDraft/types";
import type { InvoiceSettings } from "@/lib/invoices/types";
import { contentForInquiry } from "@/lib/invoices/create";
import { resolveBooking } from "@/lib/extension/bookingResolution";
vi.mock("@/lib/extension/bookingResolution", () => ({ INQUIRIES_TABLE: "inquiries", BOOKING_INQUIRY_COLUMNS: "id,name,email", resolveBooking: vi.fn() }));
it("autofills the client phone alongside confirmed details from the inquiry and email resolver", async () => {
  const inquiry = { id: 1, name: "Test Client", email: "test@example.com", phone: "555-0100", session_type: "Engagement", message: "", location: "Pier 7", school: null, people: "2", date_in_mind: "January 23, 2027" };
  const facts = { ...NO_FACTS, source: "email" as const, date_status: "confirmed" as const, date: "2027-01-23", location: "Pier 7" };
  vi.mocked(resolveBooking).mockResolvedValue({ ok: true, facts, draft: buildInvoiceDraft(inquiry, facts) });
  const select = vi.fn().mockReturnValue({ eq: () => ({ maybeSingle: async () => ({ data: inquiry, error: null }) }) });
  const db = { from: () => ({ select }) } as unknown as SupabaseClient;
  const content = await contentForInquiry(db, 1, "2026-12-10", { retainer_due_days: 7, default_tax_rate_bps: 0 } as InvoiceSettings);
  expect(select.mock.calls[0][0]).toContain("phone");
  expect(content.fields).toMatchObject({ client_name: inquiry.name, client_email: inquiry.email, client_phone: inquiry.phone, session_date: "2027-01-23", due_date: "2027-01-23" });
  expect(content.schedule.map(row => row.due_date)).toEqual(["2026-12-17", "2027-01-23"]);
});
