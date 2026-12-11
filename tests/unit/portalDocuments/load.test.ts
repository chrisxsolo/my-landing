// The loader behind the portal's invoice, contract and gallery: who gets
// documents, and who must keep seeing exactly what they saw before.
import { beforeAll, describe, expect, it } from "vitest";
import { CLIENT_SESSION_TABLE } from "@/lib/clientSessions";
import { INQUIRIES_TABLE } from "@/lib/clientSessionInquirySeed";
import { CONTRACTS_TABLE } from "@/lib/contracts/constants";
import { GALLERY_TABLES } from "@/lib/galleries/constants";
import { INVOICES_TABLE, INVOICE_ITEMS_TABLE, INVOICE_SCHEDULE_TABLE, LEDGER_TABLE } from "@/lib/invoices/constants";
import { loadPortalDocuments, loadPortalDocumentsSafely } from "@/lib/portalDocuments/load";
import { contractRow } from "../contracts/fixtures";
import { fakeSupabase } from "../support/fakeSupabase";
import { ANA, INVOICE_ID, NOW, OTHER_SESSION_ID, SESSION_ID, invoiceRow, sessionRow } from "./fixtures";

beforeAll(() => {
  process.env.CLIENT_LINK_SECRET = "unit-test-secret-not-used-anywhere-else";
});

type Rows = Record<string, unknown>[];

function database(over: Record<string, Rows> = {}) {
  return fakeSupabase({
    [CLIENT_SESSION_TABLE]: [],
    [INQUIRIES_TABLE]: [{ id: 501, email: ANA, session_type: "Graduation", session_date: "2027-05-16", date_in_mind: null }],
    [INVOICES_TABLE]: [invoiceRow() as unknown as Rows[number]],
    [INVOICE_ITEMS_TABLE]: [], [INVOICE_SCHEDULE_TABLE]: [], [LEDGER_TABLE]: [],
    [CONTRACTS_TABLE]: [contractRow({ status: "sent", client_email: ANA, inquiry_id: 501 }) as unknown as Rows[number]],
    [GALLERY_TABLES.galleries]: [{
      id: "g1", slug: "ana-grad", status: "published", expires_at: null, is_practice: false, client_email: "Ana@Example.com",
      client_session_id: SESSION_ID, inquiry_id: null, created_at: "2027-06-01T00:00:00Z",
    }],
    ...over,
  });
}

describe("loadPortalDocuments", () => {
  it("fills a new session from the client's invoice, contract and gallery", async () => {
    const documents = await loadPortalDocuments(database().client, [sessionRow()], NOW);
    const filled = documents.get(SESSION_ID);
    expect(filled?.invoice).toMatchObject({ status: "Unpaid", action: "View invoice" });
    expect(filled?.invoice?.href).toMatch(/^\/invoice\/[A-Za-z0-9_-]{44}$/);
    expect(filled?.contract).toMatchObject({ status: "Awaiting your signature" });
    expect(filled?.contract?.href).toMatch(/^\/contract\/[A-Za-z0-9_-]{44}$/);
    expect(filled?.galleryHref).toBe("/gallery/ana-grad");
  });

  it("leaves a session from before auto-fill untouched, without reading anything", async () => {
    const db = database();
    const documents = await loadPortalDocuments(db.client, [sessionRow({ portal_autofill: false }), sessionRow({ id: OTHER_SESSION_ID, client_email: "ben@example.com", portal_autofill: undefined })], NOW);
    expect(documents.size).toBe(0);
    expect(db.reads).toEqual([]);
  });

  it("reports a paid invoice as paid", async () => {
    const db = database({ [LEDGER_TABLE]: [{ id: 1, invoice_id: INVOICE_ID, inquiry_id: 501, amount_cents: 42500, method: "Zelle", payment_type: "full", note: "", status: "active", paid_at: "2027-03-11T00:00:00Z", source: "manual" }] });
    const documents = await loadPortalDocuments(db.client, [sessionRow()], NOW);
    expect(documents.get(SESSION_ID)?.invoice?.status).toBe("Paid");
  });

  it("never shows a draft, void or practice invoice", async () => {
    const db = database({
      [INVOICES_TABLE]: [
        invoiceRow({ status: "draft" }), invoiceRow({ id: "22222222-2222-4222-8222-222222222222", status: "void" }),
        invoiceRow({ id: "33333333-3333-4333-8333-333333333333", is_practice: true }),
      ] as unknown as Rows,
      [CONTRACTS_TABLE]: [], [GALLERY_TABLES.galleries]: [],
    });
    expect((await loadPortalDocuments(db.client, [sessionRow()], NOW)).size).toBe(0);
  });

  it("never offers one client's documents to another", async () => {
    const ben = sessionRow({ client_email: "ben@example.com" });
    expect((await loadPortalDocuments(database().client, [ben], NOW)).size).toBe(0);
  });

  it("gives a client with two sessions only the documents tied to each", async () => {
    const family = sessionRow({ id: OTHER_SESSION_ID, session_type: "Family", session_date: "2027-09-01" });
    const documents = await loadPortalDocuments(database().client, [sessionRow(), family], NOW);
    expect(documents.get(SESSION_ID)?.invoice?.status).toBe("Unpaid");
    expect(documents.has(OTHER_SESSION_ID)).toBe(false);
  });

  it("still answers when the documents cannot be read", async () => {
    const db = fakeSupabase({}, { failRead: { table: INVOICES_TABLE } });
    const documents = await loadPortalDocumentsSafely(db.client, [sessionRow()]);
    expect(documents.size).toBe(0);
  });
});
