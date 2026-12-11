import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadBookingPreparation } from "@/lib/bookingBundles/preparation";

function database(invoiceEmail: string): SupabaseClient {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ error: null, data: {
    client_email: "sample@example.com", invoice: { client_email: invoiceEmail }, prep_message: "Bring your cap.", questions: [], answers: { q1: "Private answer" }, submitted_at: null, revision: 1,
  } }) };
  return { from: () => query } as unknown as SupabaseClient;
}
describe("public booking preparation projection", () => {
  it("fails closed after an invoice is reassigned to a different recipient", async () => {
    expect(await loadBookingPreparation(database("other@example.com"), "invoice")).toBeNull();
  });
  it("returns only public preparation fields for the same recipient", async () => {
    const result = await loadBookingPreparation(database(" Sample@Example.com "), "invoice");
    expect(result?.prep_message).toBe("Bring your cap.");
    expect(result).not.toHaveProperty("client_email"); expect(result).not.toHaveProperty("invoice");
  });
});
