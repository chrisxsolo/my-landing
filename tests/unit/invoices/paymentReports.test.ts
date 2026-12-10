// A client's "I've sent my payment" report. It is a claim: these tests pin
// what a report may be filed against, that the invoice and the client always
// come from the server's own record, and that the client's page is told only
// the little it needs.

import { afterEach, describe, expect, it, vi } from "vitest";
import { invoiceMetrics, summarizeInvoice } from "@/lib/invoices/adminView";
import { InvoiceError } from "@/lib/invoices/errors";
import {
  dismissPaymentReport, loadPaymentReports, MAX_PENDING_REPORTS, MAX_REPORTS_PER_DAY, paymentReportsEnabled, pendingReportCounts, publicPaymentReports,
  reportsOr, requirePendingReport, submitPaymentReport, verifyPaymentReport,
} from "@/lib/invoices/paymentReports";
import {
  invoiceSettingsSchema, paymentReportSchema, type InvoicePaymentReportRow, type InvoicePaymentRow, type InvoiceRecord, type InvoiceRow, type InvoiceSettings,
} from "@/lib/invoices/types";
import { fakeSupabase } from "../support/fakeSupabase";

const INVOICE = "11111111-1111-4111-8111-111111111111";
const KEY = "33333333-3333-4333-8333-333333333333";
const TODAY = "2027-03-10";

const settings = (over: Record<string, unknown> = {}): InvoiceSettings => invoiceSettingsSchema.parse({
  business_name: "SoloXSnaps", contact_email: "studio@example.com", contact_phone: "", banner_image_url: "", accepted_methods: ["zelle", "venmo"],
  recipient_name: "Synthetic Studio Owner", zelle_recipient: "pay@example.com", zelle_qr_url: "", venmo_username: "@synthetic-studio", venmo_link: "",
  venmo_qr_url: "", payment_instructions: "", reference_instructions: "", default_tax_rate_bps: 0, retainer_due_days: 2, reminders_enabled: false, ...over,
});

const invoiceRow = (over: Partial<InvoiceRow> = {}): InvoiceRow => ({
  id: INVOICE, invoice_number: 2001, is_practice: false, status: "sent", currency: "USD", inquiry_id: 501, client_session_id: null,
  client_name: "Ana Synthetic", client_email: "ana@example.com", client_phone: "", service_key: "engagement", service_label: "Engagement photography",
  session_date: "2027-06-12", session_time: "", location: "Pier 7", city: "San Francisco", county: "San Francisco County", issue_date: TODAY,
  due_date: "2027-06-12", notes: "", internal_notes: "", tax_rate_bps: 0, subtotal_cents: 50000, discount_cents: 0, tax_cents: 0, total_cents: 50000,
  review_reasons: [], pricing_snapshot: null, link_version: 4, link_expires_at: "2028-03-10T00:00:00Z", sent_at: "2027-03-10T19:00:00Z",
  first_viewed_at: null, last_viewed_at: null, view_count: 0, voided_at: null, void_reason: null, revision: 2,
  created_at: "2027-03-10T18:00:00Z", updated_at: "2027-03-10T19:00:00Z", ...over,
});

const HALVES = [
  { id: "r", invoice_id: INVOICE, position: 1, kind: "retainer" as const, label: "Initial retainer", amount_cents: 25000, due_date: "2027-03-12" },
  { id: "b", invoice_id: INVOICE, position: 2, kind: "balance" as const, label: "Remaining balance", amount_cents: 25000, due_date: "2027-06-12" },
];
const paid = (cents: number): InvoicePaymentRow => ({
  id: 71, invoice_id: INVOICE, inquiry_id: 501, amount_cents: cents, method: "Zelle", payment_type: "deposit_1", note: "", status: "active", paid_at: "2027-03-09T20:00:00Z", source: "auto",
});
const record = (over: Partial<InvoiceRecord> = {}, invoice: Partial<InvoiceRow> = {}): InvoiceRecord => ({
  invoice: invoiceRow(invoice), items: [], schedule: HALVES, payments: [], ...over,
});
const input = (over: Record<string, unknown> = {}) => paymentReportSchema.parse({ idempotency_key: KEY, method: "zelle", amount: "250.00", ...over });

const report = (over: Partial<InvoicePaymentReportRow> = {}): InvoicePaymentReportRow => ({
  id: "44444444-4444-4444-8444-444444444444", invoice_id: INVOICE, idempotency_key: KEY, method: "zelle", amount_cents: 25000,
  payer_name: "Ana S", reference: "ZL-1", status: "pending", reported_at: "2027-03-10T20:00:00Z", reviewed_at: null, reviewed_by: null,
  review_note: null, payment_id: null, notification_status: "failed", notification_attempts: 2, notification_next_attempt_at: "2027-03-10T20:10:00Z",
  notification_lease_until: null, notification_sent_at: null, notification_provider_id: null, notification_error: "provider said no", ...over,
});

/** A database that records what the report function was asked, and answers "created". */
function database() {
  const calls: Record<string, unknown>[] = [];
  const fake = fakeSupabase({}, { rpc: { submit_invoice_payment_report: (args) => { calls.push(args); return { outcome: "created", report: report() }; } } });
  return { db: fake.client, calls };
}

const refusal = (work: Promise<unknown>) => work.then(() => null, (error: unknown) => (error instanceof InvoiceError ? error.code : String(error)));

describe("reading reports", () => {
  it("records a payment only against a report that is still waiting on this invoice", async () => {
    const fake = fakeSupabase({ invoice_payment_reports: [{ ...report() }, { ...report({ id: "66666666-6666-4666-8666-666666666666", status: "dismissed" }) }] });
    expect((await requirePendingReport(fake.client, INVOICE, report().id)).status).toBe("pending");
    expect(await refusal(requirePendingReport(fake.client, INVOICE, "66666666-6666-4666-8666-666666666666"))).toBe("payment_report_already_resolved");
    expect(await refusal(requirePendingReport(fake.client, "99999999-9999-4999-8999-999999999999", report().id))).toBe("payment_report_not_found");
  });

  it("lets the invoice open when reports cannot be read, and says so in the log", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = fakeSupabase({}, { failRead: { table: "invoice_payment_reports", message: "relation does not exist" } });
    expect(await reportsOr(loadPaymentReports(broken.client, INVOICE), null, "client page")).toBeNull();
    expect(await reportsOr(pendingReportCounts(broken.client), new Map(), "admin list")).toEqual(new Map());
    expect(logged.mock.calls.map(([message]) => String(message)).filter((message) => message.includes("could not be read"))).toHaveLength(2);
    logged.mockRestore();
  });
});

describe("filing a payment report", () => {
  it("files against the invoice and link version the server resolved, with the amount in whole cents", async () => {
    const { db, calls } = database();
    const result = await submitPaymentReport(db, record(), settings(), input({ payer_name: "  Ana S ", reference: "ZL-1" }), TODAY);
    expect(result.outcome).toBe("created");
    expect(calls).toEqual([{
      p_invoice_id: INVOICE, p_link_version: 4, p_idempotency_key: KEY, p_method: "zelle", p_amount_cents: 25000, p_payer_name: "Ana S", p_reference: "ZL-1",
      p_separate: false, p_max_pending: MAX_PENDING_REPORTS, p_max_daily: MAX_REPORTS_PER_DAY,
    }]);
  });

  it("accepts a partial amount and the whole balance, and nothing above the balance", async () => {
    const { db, calls } = database();
    await submitPaymentReport(db, record(), settings(), input({ amount: "100" }), TODAY);
    await submitPaymentReport(db, record(), settings(), input({ amount: "$500.00" }), TODAY);
    expect(calls.map((call) => call.p_amount_cents)).toEqual([10000, 50000]);
    expect(await refusal(submitPaymentReport(db, record(), settings(), input({ amount: "500.01" }), TODAY))).toBe("payment_report_over_balance");
    expect(await refusal(submitPaymentReport(db, record({ payments: [paid(25000)] }), settings(), input({ amount: "250.01" }), TODAY))).toBe("payment_report_over_balance");
    expect(calls).toHaveLength(2);
  });

  it.each(["0", "0.00", "-5", "12.345", "abc", "1e3", " "])("refuses the amount %j before the database is asked", async (amount) => {
    const { db, calls } = database();
    const parsed = paymentReportSchema.safeParse({ idempotency_key: KEY, method: "zelle", amount });
    const code = parsed.success ? await refusal(submitPaymentReport(db, record(), settings(), parsed.data, TODAY)) : "rejected_by_schema";
    expect(["payment_report_invalid_amount", "rejected_by_schema"]).toContain(code);
    expect(calls).toHaveLength(0);
  });

  it.each([
    ["a draft", record({}, { status: "draft" }), "payment_report_not_payable"],
    ["a void invoice", record({}, { status: "void" }), "payment_report_not_payable"],
    ["an issued invoice with no payment schedule", record({ schedule: [] }), "payment_report_not_payable"],
    ["a settled invoice", record({ payments: [paid(50000)] }), "payment_report_nothing_owed"],
    ["a zero-total invoice", record({ schedule: [] }, { total_cents: 0, subtotal_cents: 0 }), "payment_report_nothing_owed"],
  ])("refuses a report on %s", async (_name, target, code) => {
    const { db, calls } = database();
    expect(await refusal(submitPaymentReport(db, target, settings(), input(), TODAY))).toBe(code);
    expect(calls).toHaveLength(0);
  });

  it("refuses a method the studio does not offer right now", async () => {
    const { db, calls } = database();
    const zelleOnly = settings({ accepted_methods: ["zelle"] });
    expect(await refusal(submitPaymentReport(db, record(), zelleOnly, input({ method: "venmo" }), TODAY))).toBe("payment_report_method_unavailable");
    // Accepted in settings but with no recipient entered is not offered either.
    expect(await refusal(submitPaymentReport(db, record(), settings({ venmo_username: "" }), input({ method: "venmo" }), TODAY))).toBe("payment_report_method_unavailable");
    expect(calls).toHaveLength(0);
  });

  it("turns the database's own refusals into plain answers", async () => {
    for (const code of ["payment_report_key_reused", "payment_report_too_many", "payment_report_link_invalid", "payment_report_nothing_owed"]) {
      const db = { ...fakeSupabase({}).client, rpc: async () => ({ data: null, error: { message: code } }) } as never;
      expect(await refusal(submitPaymentReport(db, record(), settings(), input(), TODAY))).toBe(code);
    }
  });

  it("answers a repeated request with the report it already made, even after the invoice was paid in full", async () => {
    const calls: Record<string, unknown>[] = [];
    const fake = fakeSupabase({ invoice_payment_reports: [{ ...report() }] }, { rpc: { submit_invoice_payment_report: (args) => { calls.push(args); return { outcome: "replayed", report: report() }; } } });
    const settled = record({ payments: [paid(50000)] });
    expect((await submitPaymentReport(fake.client, settled, settings(), input({ payer_name: "Ana S", reference: "ZL-1" }), TODAY)).outcome).toBe("replayed");
    expect(calls).toHaveLength(1);
    // A new request on the same settled invoice is still refused in plain words.
    expect(await refusal(submitPaymentReport(fake.client, settled, settings(), input({ idempotency_key: "55555555-5555-4555-8555-555555555555" }), TODAY))).toBe("payment_report_nothing_owed");
    expect(calls).toHaveLength(1);
  });

  it("refuses control, direction-override and line-separator characters in what a client types", () => {
    for (const text of ["two\nlines", "tab\there", "sep\u2028arator", "para\u2029graph", "next\u0085line", "over\u202eride", "zero\u200bwidth"]) {
      expect(paymentReportSchema.safeParse({ idempotency_key: KEY, method: "zelle", amount: "250.00", reference: text }).success).toBe(false);
    }
    expect(paymentReportSchema.safeParse({ idempotency_key: KEY, method: "zelle", amount: "250.00", payer_name: "Ana María O’Neil-Ng", reference: "ZL #1 / 10 Mar" }).success).toBe(true);
  });
});

describe("what a client may post", () => {
  const base = { idempotency_key: KEY, method: "zelle", amount: "250.00" };

  it("has no field for an invoice, a client, an email address or a destination", () => {
    for (const extra of [{ invoice_id: INVOICE }, { client_email: "other@example.com" }, { to: "attacker@example.com" }, { status: "verified" }, { payment_id: 7 }]) {
      expect(paymentReportSchema.safeParse({ ...base, ...extra }).success, JSON.stringify(extra)).toBe(false);
    }
  });

  it("bounds and cleans the text a client types", () => {
    expect(paymentReportSchema.safeParse({ ...base, payer_name: "x".repeat(121) }).success).toBe(false);
    expect(paymentReportSchema.safeParse({ ...base, reference: "x".repeat(121) }).success).toBe(false);
    expect(paymentReportSchema.safeParse({ ...base, reference: "line one\nBcc: someone@example.com" }).success).toBe(false);
    expect(paymentReportSchema.safeParse({ ...base, method: "cash" }).success).toBe(false);
    expect(paymentReportSchema.safeParse({ ...base, idempotency_key: "not-a-key" }).success).toBe(false);
    expect(paymentReportSchema.parse({ ...base, payer_name: "  Ana S  " })).toMatchObject({ payer_name: "Ana S", reference: "", separate_transfer: false });
  });
});

describe("what the client's page is told", () => {
  const now = new Date("2027-03-11T00:00:00Z");

  it("gets the method, amount and time of each waiting report, and nothing else", () => {
    const shown = publicPaymentReports([report({ review_note: "INTERNAL: looks fake", payment_id: 71 })], now);
    expect(shown).toEqual({ pending: [{ method: "zelle", amountCents: 25000, reportedAt: "2027-03-10T20:00:00Z" }], closed: null, canReport: true });
    const serialized = JSON.stringify(shown);
    for (const secret of ["4444", KEY, INVOICE, "INTERNAL", "provider said no", "ZL-1", "Ana S", "failed", "71"]) expect(serialized, secret).not.toContain(secret);
  });

  it("says when the latest report was closed without a payment, for a while", () => {
    const dismissed = report({ status: "dismissed", reviewed_at: "2027-03-10T22:00:00Z", review_note: "no transfer" });
    expect(publicPaymentReports([dismissed], now).closed).toEqual({ method: "zelle", amountCents: 25000, reportedAt: "2027-03-10T20:00:00Z" });
    expect(publicPaymentReports([dismissed], new Date("2027-04-10T00:00:00Z")).closed).toBeNull();
    expect(publicPaymentReports([report({ status: "verified", reviewed_at: "2027-03-10T22:00:00Z" })], now).closed).toBeNull();
    // A newer waiting report replaces the closed notice.
    expect(publicPaymentReports([report(), dismissed], now)).toMatchObject({ pending: [{ amountCents: 25000 }], closed: null });
  });

  it("stops offering a new report once the invoice holds as many open ones as it may", () => {
    const open = Array.from({ length: MAX_PENDING_REPORTS }, () => report());
    expect(publicPaymentReports(open, now).canReport).toBe(false);
    expect(publicPaymentReports(open.slice(1), now).canReport).toBe(true);
  });
});

describe("reviewing a report", () => {
  it("verifies against a ledger payment and dismisses without one, and never writes anything else", async () => {
    const calls: Record<string, unknown>[] = [];
    const fake = fakeSupabase({}, { rpc: { resolve_invoice_payment_report: (args) => { calls.push(args); return { replayed: false, report: report() }; } } });
    await verifyPaymentReport(fake.client, INVOICE, "r1", 71);
    await dismissPaymentReport(fake.client, INVOICE, "r1", "no transfer arrived");
    expect(calls).toEqual([
      { p_invoice_id: INVOICE, p_report_id: "r1", p_resolution: "verified", p_payment_id: 71, p_note: null, p_actor: "admin" },
      { p_invoice_id: INVOICE, p_report_id: "r1", p_resolution: "dismissed", p_payment_id: null, p_note: "no transfer arrived", p_actor: "admin" },
    ]);
    expect(fake.ops).toEqual([]);
  });
});

describe("a report is not money", () => {
  it("leaves every admin figure as it was, however many reports are waiting", () => {
    const target = record({ payments: [paid(10000)] });
    const plain = summarizeInvoice(target, TODAY);
    const reported = summarizeInvoice(target, TODAY, undefined, 3);
    expect(reported).toEqual({ ...plain, pendingReports: 3 });
    expect(reported).toMatchObject({ paidCents: 10000, outstandingCents: 40000, status: plain.status, unpaid: plain.unpaid });
    expect(invoiceMetrics([target], [reported], TODAY)).toEqual(invoiceMetrics([target], [plain], TODAY));
  });

  it("flags an issued invoice whose balance has no schedule to pay it by, and no other", () => {
    expect(summarizeInvoice(record({ schedule: [] }), TODAY).scheduleProblem).toBe(true);
    expect(summarizeInvoice(record(), TODAY).scheduleProblem).toBe(false);
    expect(summarizeInvoice(record({ schedule: [] }, { status: "draft" }), TODAY).scheduleProblem).toBe(false);
    expect(summarizeInvoice(record({ payments: [paid(50000)] }), TODAY).scheduleProblem).toBe(false);
  });
});

describe("the off switch", () => {
  afterEach(() => { delete process.env.INVOICE_PAYMENT_REPORTS; });

  it("is on unless INVOICE_PAYMENT_REPORTS is off", () => {
    expect(paymentReportsEnabled()).toBe(true);
    process.env.INVOICE_PAYMENT_REPORTS = " OFF ";
    expect(paymentReportsEnabled()).toBe(false);
    process.env.INVOICE_PAYMENT_REPORTS = "on";
    expect(paymentReportsEnabled()).toBe(true);
  });
});
