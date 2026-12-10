// POST /api/invoice/:token/payment-reports, the one request that files a
// client's payment report. These tests pin who may call it, what it accepts,
// what it gives back, and that the studio is emailed once per new report and
// never for anything else. The database and the mailer are replaced.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { InvoiceError } from "@/lib/invoices/errors";

const mocks = vi.hoisted(() => ({
  link: { access: "granted" } as Record<string, unknown>,
  resolveArgs: [] as unknown[][],
  submit: vi.fn(),
  deliver: vi.fn<(...args: unknown[]) => Promise<string>>(async () => "sent"),
  afterWork: [] as (() => unknown)[],
  rows: [] as Record<string, unknown>[],
}));

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (work: () => unknown) => { mocks.afterWork.push(work); } }));
vi.mock("@/lib/supabaseServer", () => ({ createSupabaseServerClient: () => ({}) }));
vi.mock("@/lib/invoices/clientLink", () => ({ resolveInvoiceLink: async (...args: unknown[]) => { mocks.resolveArgs.push(args); return mocks.link; } }));
vi.mock("@/lib/invoices/settings", () => ({ loadInvoiceSettings: async () => ({}) }));
vi.mock("@/lib/invoices/paymentReportNotifications", () => ({ deliverPaymentReportNotice: mocks.deliver }));
vi.mock("@/lib/invoices/paymentReports", async (original) => ({
  ...(await original<typeof import("@/lib/invoices/paymentReports")>()),
  submitPaymentReport: mocks.submit,
  loadPaymentReports: async () => mocks.rows,
}));

const route = await import("@/app/api/invoice/[token]/payment-reports/route");

const TOKEN = "a".repeat(44);
const KEY = "33333333-3333-4333-8333-333333333333";
const REPORT = "44444444-4444-4444-8444-444444444444";
const INVOICE = "11111111-1111-4111-8111-111111111111";
const SECRET = "unit-test-admin-session";
const BODY = { idempotency_key: KEY, method: "zelle", amount: "250.00", payer_name: "", reference: "", separate_transfer: false };
const row = { id: REPORT, invoice_id: INVOICE, idempotency_key: KEY, method: "zelle", amount_cents: 25000, status: "pending", reported_at: "2027-03-10T20:00:00Z", reviewed_at: null, review_note: "internal", notification_error: "smtp" };

let caller = 0;
interface Options { headers?: Record<string, string>; body?: string; ip?: string }
function post({ headers = {}, body = JSON.stringify(BODY), ip }: Options = {}) {
  caller += 1;
  const request = new NextRequest(`http://localhost/api/invoice/${TOKEN}/payment-reports`, {
    method: "POST", body,
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", origin: "http://localhost", "x-forwarded-for": ip ?? `198.51.100.${caller}`, ...headers },
  });
  return route.POST(request, { params: Promise.resolve({ token: TOKEN }) });
}

beforeAll(() => { process.env.ADMIN_SESSION_SECRET = SECRET; });
beforeEach(() => {
  mocks.link = { access: "granted", preview: false, record: { invoice: { id: INVOICE } } };
  mocks.resolveArgs.length = 0;
  mocks.afterWork.length = 0;
  mocks.rows = [row];
  mocks.submit.mockReset().mockResolvedValue({ outcome: "created", report: row });
  mocks.deliver.mockClear();
  delete process.env.INVOICE_PAYMENT_REPORTS;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("who may file a report", () => {
  it("exists only as a POST: no request that merely reads can file one", () => {
    expect(Object.keys(route).filter((name) => /^(GET|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(name))).toEqual([]);
  });

  it.each([
    ["another site", { "sec-fetch-site": "cross-site" }],
    ["a sibling subdomain", { "sec-fetch-site": "same-site" }],
    ["a form post", { "content-type": "application/x-www-form-urlencoded" }],
    ["plain text", { "content-type": "text/plain" }],
  ])("answers %s with a bare 404 and never looks at the link", async (_name, headers) => {
    const response = await post({ headers });
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("");
    expect(mocks.resolveArgs).toEqual([]);
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("falls back to the Origin when the browser sends no fetch metadata", async () => {
    expect((await post({ headers: { "sec-fetch-site": "", origin: "https://evil.example" } })).status).toBe(404);
    expect((await post({ headers: { "sec-fetch-site": "", origin: "" } })).status).toBe(404);
    expect((await post({ headers: { "sec-fetch-site": "", origin: "http://localhost" } })).status).toBe(201);
  });

  it("refuses the signed-in photographer, so a preview can never file a report", async () => {
    const response = await post({ headers: { cookie: `admin_session=${SECRET}` } });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "payment_report_preview" });
    expect(mocks.resolveArgs).toEqual([]);
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("always opens the link as a client, never with the admin bypass", async () => {
    await post();
    expect(mocks.resolveArgs).toHaveLength(1);
    expect(mocks.resolveArgs[0][1]).toBe(TOKEN);
    expect(mocks.resolveArgs[0][2]).toBe(false);
  });

  it("answers a link that opens nothing exactly like one that never existed, and says only that an expired one expired", async () => {
    mocks.link = { access: "denied" };
    const denied = await post();
    expect(denied.status).toBe(404);
    expect(await denied.text()).toBe("");
    mocks.link = { access: "expired" };
    const expired = await post();
    expect(expired.status).toBe(410);
    expect(await expired.json()).toMatchObject({ code: "payment_report_link_invalid" });
    mocks.submit.mockRejectedValueOnce(new InvoiceError("invoice_not_found", 404, "This invoice was not found."));
    mocks.link = { access: "granted", preview: false, record: { invoice: { id: INVOICE } } };
    expect((await post()).status).toBe(404);
    expect(mocks.deliver).not.toHaveBeenCalled();
  });

  it("refuses everything when reports are switched off", async () => {
    process.env.INVOICE_PAYMENT_REPORTS = "off";
    const response = await post();
    expect(response.status).toBe(503);
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("slows one address down, whatever it sends", async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 8; attempt += 1) statuses.push((await post({ ip: "203.0.113.200" })).status);
    expect(statuses.slice(0, 6)).toEqual([201, 201, 201, 201, 201, 201]);
    expect(statuses.slice(6)).toEqual([429, 429]);
    expect(mocks.submit).toHaveBeenCalledTimes(6);
  });
});

describe("what it accepts", () => {
  it.each([
    ["not JSON", "amount=250", 400],
    ["an empty body", "", 400],
    ["a posted invoice id", JSON.stringify({ ...BODY, invoice_id: INVOICE }), 400],
    ["a posted destination", JSON.stringify({ ...BODY, to: "attacker@example.com" }), 400],
    ["no idempotency key", JSON.stringify({ ...BODY, idempotency_key: undefined }), 400],
    ["an unknown method", JSON.stringify({ ...BODY, method: "wire" }), 400],
    ["an oversized body", JSON.stringify({ ...BODY, reference: "x".repeat(3000) }), 413],
  ])("refuses %s before the link is opened", async (_name, body, status) => {
    const response = await post({ body });
    expect(response.status).toBe(status);
    expect(mocks.resolveArgs).toEqual([]);
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("passes the server's refusal on in plain words", async () => {
    mocks.submit.mockRejectedValueOnce(new InvoiceError("payment_report_nothing_owed", 409, "Nothing is owed on this invoice."));
    const response = await post();
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: "payment_report_nothing_owed", error: "Nothing is owed on this invoice." });
  });

  it("hides what went wrong inside the server", async () => {
    mocks.submit.mockRejectedValueOnce(new Error(`relation "invoice_payment_reports" token=${TOKEN}`));
    const response = await post();
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).not.toContain("relation");
    expect(text).not.toContain(TOKEN);
    expect(text).toContain("Nothing was sent to the studio");
  });
});

describe("what it does", () => {
  it("answers a new report with 201, private headers, and only what the client's page may know", async () => {
    const response = await post();
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("x-robots-tag")).toContain("noindex");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    const body = await response.json();
    expect(body).toEqual({ outcome: "created", reports: { pending: [{ method: "zelle", amountCents: 25000, reportedAt: "2027-03-10T20:00:00Z" }], closed: null, canReport: true } });
    for (const secret of [REPORT, INVOICE, KEY, "internal", "smtp"]) expect(JSON.stringify(body)).not.toContain(secret);
  });

  it("emails the studio once for a new report, after the answer", async () => {
    await post();
    expect(mocks.deliver).not.toHaveBeenCalled();
    expect(mocks.afterWork).toHaveLength(1);
    await mocks.afterWork[0]();
    expect(mocks.deliver).toHaveBeenCalledTimes(1);
    expect(mocks.deliver.mock.calls[0][1]).toBe(REPORT);
  });

  it.each(["replayed", "duplicate_pending"])("sends no second email when the report comes back as %s", async (outcome) => {
    mocks.submit.mockResolvedValueOnce({ outcome, report: row });
    const response = await post();
    expect(response.status).toBe(200);
    expect((await response.json()).outcome).toBe(outcome);
    expect(mocks.afterWork).toEqual([]);
    expect(mocks.deliver).not.toHaveBeenCalled();
  });

  it("still answers when the email fails: the report is saved either way", async () => {
    mocks.deliver.mockRejectedValueOnce(new Error("provider down"));
    expect((await post()).status).toBe(201);
    await expect(mocks.afterWork[0]()).resolves.toBeUndefined();
  });
});
