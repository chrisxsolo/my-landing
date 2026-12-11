import { beforeAll, expect, it } from "vitest";
import { linkedBookingContract } from "@/lib/bookingJourney/load";
import type { InvoiceRecord } from "@/lib/invoices/types";
import { fakeSupabase } from "./support/fakeSupabase";
import { invoiceRow } from "./portalDocuments/fixtures";
import { contractRow } from "./contracts/fixtures";
beforeAll(() => { process.env.CLIENT_LINK_SECRET = "synthetic-journey-load-secret"; });
const invoice = invoiceRow();
const record = { invoice, items: [], schedule: [], ledger: [] } as unknown as InvoiceRecord;
it.each(["declined", "void"] as const)("keeps the newest %s agreement visible instead of choosing its superseded predecessor", async status => {
  const older = contractRow({ status: "sent", invoice_id: invoice.id, client_email: invoice.client_email, contract_number: 1, superseded_by_id: "22222222-2222-4222-8222-222222222222" });
  const newest = contractRow({ id: "22222222-2222-4222-8222-222222222222", status, invoice_id: invoice.id, client_email: invoice.client_email, contract_number: 2 });
  const db = fakeSupabase({ contracts: [older, newest] as unknown as Record<string, unknown>[] });
  expect((await linkedBookingContract(db.client, record))?.id).toBe(newest.id);
});
it("still excludes drafts, practice records, and agreements for another recipient", async () => {
  const base = { invoice_id: invoice.id, client_email: invoice.client_email };
  const rows = [contractRow({ ...base, status: "draft" }), contractRow({ ...base, status: "sent", is_practice: true }), contractRow({ ...base, status: "sent", client_email: "other@example.invalid" })];
  const db = fakeSupabase({ contracts: rows as unknown as Record<string, unknown>[] });
  expect(await linkedBookingContract(db.client, record)).toBeNull();
});
