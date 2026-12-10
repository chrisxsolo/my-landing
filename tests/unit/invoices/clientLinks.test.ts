// A client reaches an invoice only through its signed link. A link cannot be
// guessed, edited to reach another client's invoice, reused after it was
// replaced, or used to see a draft; and what a link shows carries nothing
// internal.

import { beforeAll, describe, expect, it } from "vitest";
import { documentIdFromToken, mintDocumentToken, verifyDocumentToken } from "@/lib/invoices/accessToken";
import { invoiceLinkPath, invoiceLinkUrl, resolveInvoiceLink } from "@/lib/invoices/clientLink";
import { INVOICES_TABLE, INVOICE_ITEMS_TABLE, INVOICE_SCHEDULE_TABLE, LEDGER_TABLE } from "@/lib/invoices/constants";
import { buildInvoiceDocument } from "@/lib/invoices/document";
import { paymentInstructionsFor, paymentSettingsProblems } from "@/lib/invoices/settings";
import { invoiceSettingsSchema, type InvoiceRow, type InvoiceSettings } from "@/lib/invoices/types";
import { fakeSupabase } from "../support/fakeSupabase";

const ANA = "11111111-1111-4111-8111-111111111111";
const BEN = "22222222-2222-4222-8222-222222222222";
const NOW = new Date("2027-03-10T20:00:00Z");

beforeAll(() => {
  process.env.CLIENT_LINK_SECRET = "unit-test-secret-not-used-anywhere-else";
});

const invoice = (overrides: Partial<InvoiceRow>): InvoiceRow => ({
  id: ANA, invoice_number: 2001, is_practice: false, status: "sent", currency: "USD", inquiry_id: 501, client_session_id: null,
  client_name: "Ana Synthetic", client_email: "ana@example.com", client_phone: "", service_key: "engagement",
  service_label: "Engagement photography", session_date: "2027-06-12", session_time: "", location: "Pier 7, San Francisco",
  city: "San Francisco", county: "San Francisco County", issue_date: "2027-03-10", due_date: "2027-06-12", notes: "Thank you!",
  internal_notes: "INTERNAL: client haggled, do not discount again", tax_rate_bps: 0, subtotal_cents: 65000, discount_cents: 0,
  tax_cents: 0, total_cents: 65000, review_reasons: [], pricing_snapshot: null, link_version: 1,
  link_expires_at: "2028-03-10T00:00:00Z", sent_at: "2027-03-10T19:00:00Z", first_viewed_at: null, last_viewed_at: null,
  view_count: 0, voided_at: null, void_reason: null, revision: 2, created_at: "2027-03-10T18:00:00Z", updated_at: "2027-03-10T19:00:00Z",
  ...overrides,
});

function database(rows: InvoiceRow[]) {
  return fakeSupabase({
    [INVOICES_TABLE]: rows as unknown as Record<string, unknown>[],
    [INVOICE_ITEMS_TABLE]: rows.map((row) => ({
      id: `item-${row.id}`, invoice_id: row.id, position: 1, kind: "package", catalog_key: "engagement",
      name: "Engagement Session", description: "", quantity: 1, unit_cents: 65000,
    })),
    [INVOICE_SCHEDULE_TABLE]: rows.flatMap((row) => [
      { id: `r-${row.id}`, invoice_id: row.id, position: 1, kind: "retainer", label: "Initial retainer", amount_cents: 32500, due_date: "2027-03-12" },
      { id: `b-${row.id}`, invoice_id: row.id, position: 2, kind: "balance", label: "Remaining balance", amount_cents: 32500, due_date: "2027-06-12" },
    ]),
    [LEDGER_TABLE]: [
      { id: 71, invoice_id: ANA, inquiry_id: 501, amount_cents: 32500, method: "Zelle", payment_type: "deposit_1", note: "Recorded on invoice #2001 · Ref ZL-99", status: "active", paid_at: "2027-03-09T20:00:00Z", source: "auto" },
      { id: 72, invoice_id: ANA, inquiry_id: 501, amount_cents: 5000, method: "Venmo", payment_type: "other", note: "typo", status: "voided", paid_at: "2027-03-09T21:00:00Z", source: "auto" },
    ],
  }).client;
}

describe("document tokens", () => {
  it("round-trips an id and verifies only for that document, scope and version", () => {
    const token = mintDocumentToken("invoice", ANA, 1);
    expect(token).toMatch(/^[A-Za-z0-9_-]{44}$/);
    expect(documentIdFromToken(token)).toBe(ANA);
    expect(verifyDocumentToken("invoice", token, ANA, 1)).toBe(true);
    expect(verifyDocumentToken("invoice", token, ANA, 2)).toBe(false);
    expect(verifyDocumentToken("contract", token, ANA, 1)).toBe(false);
    expect(verifyDocumentToken("invoice", token, BEN, 1)).toBe(false);
  });

  it("rejects a token whose id was swapped for another client's", () => {
    const mine = mintDocumentToken("invoice", ANA, 1);
    const theirs = mintDocumentToken("invoice", BEN, 1);
    const forged = `${theirs.slice(0, 22)}${mine.slice(22)}`;
    expect(documentIdFromToken(forged)).toBe(BEN);
    expect(verifyDocumentToken("invoice", forged, BEN, 1)).toBe(false);
  });

  it("accepts one spelling of a link and no look-alike", () => {
    const token = mintDocumentToken("invoice", ANA, 1);
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    for (const position of [21, 43]) {
      const variants = [...alphabet].filter((char) => char !== token[position]).map((char) => token.slice(0, position) + char + token.slice(position + 1));
      expect(variants.filter((variant) => verifyDocumentToken("invoice", variant, ANA, 1))).toEqual([]);
    }
  });

  it("rejects anything that is not shaped like a token", () => {
    for (const bad of ["", "2001", ANA, "a".repeat(43), "a".repeat(45), `${"a".repeat(43)}/`, "../../admin"]) {
      expect(documentIdFromToken(bad), bad).toBeNull();
      expect(verifyDocumentToken("invoice", bad, ANA, 1), bad).toBe(false);
    }
  });

  it("refuses to mint a link for something that is not a document id", () => {
    expect(() => mintDocumentToken("invoice", "2001", 1)).toThrow();
  });

  it("depends on the server secret", () => {
    const token = mintDocumentToken("invoice", ANA, 1);
    process.env.CLIENT_LINK_SECRET = "a-different-secret";
    expect(verifyDocumentToken("invoice", token, ANA, 1)).toBe(false);
    process.env.CLIENT_LINK_SECRET = "unit-test-secret-not-used-anywhere-else";
    expect(verifyDocumentToken("invoice", token, ANA, 1)).toBe(true);
  });
});

describe("opening an invoice from its link", () => {
  const ana = invoice({});
  const ben = invoice({ id: BEN, invoice_number: 2002, client_name: "Ben Synthetic", client_email: "ben@example.com" });
  const token = (row: InvoiceRow) => invoiceLinkPath(row).split("/").pop() as string;

  it("puts no invoice number, name or sequential id in the address", () => {
    const url = invoiceLinkUrl(ana);
    expect(url).toMatch(/^https:\/\/www\.soloxsnaps\.com\/invoice\/[A-Za-z0-9_-]{44}$/);
    expect(url).not.toContain("2001");
    expect(invoiceLinkUrl(ana, "http://localhost:3000/")).toMatch(/^http:\/\/localhost:3000\/invoice\//);
  });

  it("opens the invoice the link was made for, and only that one", async () => {
    const db = database([ana, ben]);
    const opened = await resolveInvoiceLink(db, token(ana), false, NOW);
    expect(opened.access).toBe("granted");
    if (opened.access !== "granted") return;
    expect(opened.record.invoice.client_name).toBe("Ana Synthetic");
    expect(opened.preview).toBe(false);
    const other = await resolveInvoiceLink(db, token(ben), false, NOW);
    expect(other.access === "granted" && other.record.invoice.client_name).toBe("Ben Synthetic");
  });

  it("denies a link edited to point at another client's invoice", async () => {
    const forged = `${token(ben).slice(0, 22)}${token(ana).slice(22)}`;
    expect(await resolveInvoiceLink(database([ana, ben]), forged, false, NOW)).toEqual({ access: "denied" });
  });

  it("denies a link for an invoice that does not exist, the same way", async () => {
    expect(await resolveInvoiceLink(database([ben]), token(ana), false, NOW)).toEqual({ access: "denied" });
    expect(await resolveInvoiceLink(database([ana]), "not-a-token", false, NOW)).toEqual({ access: "denied" });
  });

  it("stops an old link working once the link is replaced", async () => {
    const old = token(ana);
    const replaced = { ...ana, link_version: 2 };
    expect(await resolveInvoiceLink(database([replaced]), old, false, NOW)).toEqual({ access: "denied" });
    expect((await resolveInvoiceLink(database([replaced]), token(replaced), false, NOW)).access).toBe("granted");
  });

  it("says a genuine link has expired, and still opens it for the photographer", async () => {
    const stale = { ...ana, link_expires_at: "2027-03-01T00:00:00Z" };
    expect(await resolveInvoiceLink(database([stale]), token(stale), false, NOW)).toEqual({ access: "expired" });
    expect((await resolveInvoiceLink(database([stale]), token(stale), true, NOW)).access).toBe("granted");
  });

  it("never shows a client a draft", async () => {
    const draft = { ...ana, status: "draft" as const, sent_at: null };
    expect(await resolveInvoiceLink(database([draft]), token(draft), false, NOW)).toEqual({ access: "denied" });
    const preview = await resolveInvoiceLink(database([draft]), token(draft), true, NOW);
    expect(preview).toMatchObject({ access: "granted", preview: true });
  });
});

describe("what a client is shown", () => {
  const settings: InvoiceSettings = invoiceSettingsSchema.parse({
    business_name: "SoloXSnaps", contact_email: "studio@example.com", contact_phone: "", banner_image_url: "",
    accepted_methods: ["zelle", "venmo"], recipient_name: "Synthetic Studio Owner", zelle_recipient: "pay@example.com",
    zelle_qr_url: "", venmo_username: "@synthetic-studio", venmo_link: "", venmo_qr_url: "http://insecure.example.com/qr.png",
    payment_instructions: "Payments are verified by hand.", reference_instructions: "Include invoice {invoice} in your payment note.",
    default_tax_rate_bps: 0, retainer_due_days: 2, reminders_enabled: false,
  });

  it("builds one document with the paid and outstanding amounts from the ledger", async () => {
    const opened = await resolveInvoiceLink(database([invoice({})]), invoiceLinkPath(invoice({})).split("/").pop() as string, false, NOW);
    if (opened.access !== "granted") throw new Error("expected the link to open");
    const document = buildInvoiceDocument(opened.record, settings, "2027-03-10");
    expect(document).toMatchObject({
      number: 2001, status: "partially_paid", statusLabel: "Partially paid", totalCents: 65000, paidCents: 32500, outstandingCents: 32500,
      next: { label: "Remaining balance", amountCents: 32500, dueDate: "2027-06-12" },
    });
    expect(document.payments.map((line) => [line.label, line.status, line.receivedOn])).toEqual([
      ["Initial retainer", "paid", "2027-03-09"], ["Remaining balance", "unpaid", null],
    ]);
  });

  it("never calls an invoice paid because no next payment could be worked out", async () => {
    const db = database([invoice({})]);
    const opened = await resolveInvoiceLink(db, invoiceLinkPath(invoice({})).split("/").pop() as string, false, NOW);
    if (opened.access !== "granted") throw new Error("expected the link to open");
    // The same invoice with its schedule gone: a balance, and no installment to ask for.
    const noSchedule = buildInvoiceDocument({ ...opened.record, schedule: [] }, settings, "2027-03-10");
    expect(noSchedule).toMatchObject({ settlement: "schedule_missing", next: null, outstandingCents: 32500, status: "partially_paid" });
    const draft = buildInvoiceDocument({ ...opened.record, invoice: { ...opened.record.invoice, status: "draft" }, schedule: [], payments: [] }, settings, "2027-03-10");
    expect(draft).toMatchObject({ preview: true, settlement: "schedule_missing", next: null, outstandingCents: 65000, paidCents: 0 });
    expect(draft.statusLabel).not.toMatch(/paid in full/i);
  });

  it("asks for the next installment capped at the balance, then says settled, void or nothing due", async () => {
    const opened = await resolveInvoiceLink(database([invoice({})]), invoiceLinkPath(invoice({})).split("/").pop() as string, false, NOW);
    if (opened.access !== "granted") throw new Error("expected the link to open");
    const { record } = opened;
    const unpaid = buildInvoiceDocument({ ...record, payments: [] }, settings, "2027-03-10");
    expect(unpaid).toMatchObject({ settlement: "payment_due", next: { label: "Initial retainer", amountCents: 32500 } });
    const settled = buildInvoiceDocument({ ...record, payments: [{ ...record.payments[0], amount_cents: 65000 }] }, settings, "2027-03-10");
    expect(settled).toMatchObject({ settlement: "settled", next: null, outstandingCents: 0, statusLabel: "Paid" });
    const voided = buildInvoiceDocument({ ...record, invoice: { ...record.invoice, status: "void" } }, settings, "2027-03-10");
    expect(voided).toMatchObject({ settlement: "void", next: null });
    // Nothing is left to pay on a cancelled invoice, so it lists no installment as unpaid or overdue.
    expect(voided.payments).toEqual([]);
    const free = buildInvoiceDocument({ ...record, invoice: { ...record.invoice, total_cents: 0, subtotal_cents: 0 }, schedule: [], payments: [] }, settings, "2027-03-10");
    expect(free).toMatchObject({ settlement: "nothing_due", next: null, statusLabel: "No payment due", outstandingCents: 0 });
  });

  it("carries nothing internal", async () => {
    const opened = await resolveInvoiceLink(database([invoice({})]), invoiceLinkPath(invoice({})).split("/").pop() as string, false, NOW);
    if (opened.access !== "granted") throw new Error("expected the link to open");
    const serialized = JSON.stringify(buildInvoiceDocument(opened.record, settings, "2027-03-10"));
    for (const secret of ["INTERNAL", "haggled", "ZL-99", "inquiry_id", "501", ANA, "ana@example.com", "pricing_snapshot", "review_reasons"]) {
      expect(serialized, secret).not.toContain(secret);
    }
  });

  it("offers only the methods that are set up, with the invoice number in the reference", () => {
    const instructions = paymentInstructionsFor(settings, 2001);
    expect(instructions.methods).toEqual([
      { method: "zelle", label: "Zelle", recipientName: "Synthetic Studio Owner", handle: "pay@example.com", link: null, qrUrl: null },
      { method: "venmo", label: "Venmo", recipientName: "Synthetic Studio Owner", handle: "@synthetic-studio", link: "https://venmo.com/u/synthetic-studio", qrUrl: null },
    ]);
    expect(instructions.reference).toBe("Include invoice #2001 in your payment note.");
    expect(paymentSettingsProblems(settings)).toEqual([]);
  });

  it("offers nothing, and blocks sending, until the photographer enters payment details", () => {
    const empty = { ...settings, zelle_recipient: "", venmo_username: "" };
    expect(paymentInstructionsFor(empty, 2001).methods).toEqual([]);
    expect(paymentSettingsProblems(empty)).toHaveLength(1);
    expect(paymentInstructionsFor({ ...settings, accepted_methods: ["zelle"] }, 2001).methods.map((method) => method.method)).toEqual(["zelle"]);
  });

  it("only links to Venmo itself", () => {
    const link = (venmo_link: string) => paymentInstructionsFor({ ...settings, venmo_link }, 1).methods[1].link;
    expect(link("https://venmo.com/code?user_id=123")).toBe("https://venmo.com/code?user_id=123");
    expect(link("https://venmo.com.evil.example/u/x")).toBe("https://venmo.com/u/synthetic-studio");
    expect(link("javascript:alert(1)")).toBe("https://venmo.com/u/synthetic-studio");
  });
});
