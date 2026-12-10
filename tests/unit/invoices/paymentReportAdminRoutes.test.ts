// The photographer's side of a payment report, and the worker that re-sends
// notices. A report is closed against a real ledger row or dismissed; closing
// it never writes money, and a payment that is recorded stays recorded even
// when closing its report fails.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { InvoiceError } from "@/lib/invoices/errors";

const mocks = vi.hoisted(() => ({
  record: vi.fn(),
  pending: vi.fn(),
  verify: vi.fn(),
  dismiss: vi.fn(),
  deliver: vi.fn(),
  worker: vi.fn(),
  reports: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/supabaseServer", () => ({ createSupabaseServerClient: () => ({}) }));
vi.mock("@/lib/invoices/store", async (original) => ({
  ...(await original<typeof import("@/lib/invoices/store")>()),
  loadInvoiceRecord: async (_db: unknown, id: string) => ({ invoice: { id, status: "sent" }, items: [], schedule: [], payments: [] }),
}));
vi.mock("@/lib/invoices/payments", () => ({ recordInvoicePayment: mocks.record, reverseInvoicePayment: vi.fn(), attachInvoicePayment: vi.fn() }));
vi.mock("@/lib/invoices/paymentReports", async (original) => ({
  ...(await original<typeof import("@/lib/invoices/paymentReports")>()),
  verifyPaymentReport: mocks.verify, dismissPaymentReport: mocks.dismiss, loadPaymentReports: async () => mocks.reports, requirePendingReport: mocks.pending,
}));
vi.mock("@/lib/invoices/paymentReportNotifications", () => ({ deliverPaymentReportNotice: mocks.deliver, runPaymentReportNoticeWorker: mocks.worker }));

const ID = "11111111-1111-4111-8111-111111111111";
const REPORT = "44444444-4444-4444-8444-444444444444";
const SECRET = "unit-test-admin-session";
const CRON = "unit-test-cron-secret";
const context = { params: Promise.resolve({ id: ID }) };
const PAYMENT = { action: "record", idempotency_key: REPORT, amount: "250.00", method: "Zelle", received_on: "2027-03-10" };
const RECORDED = { outcome: "recorded", paymentId: 71, paidCents: 25000, bookingUpdated: false, bookingFailed: [] };

const admin = (body: unknown) => new NextRequest("http://localhost/api/x", { method: "POST", body: JSON.stringify(body), headers: { cookie: `admin_session=${SECRET}` } });

beforeAll(() => {
  process.env.ADMIN_SESSION_SECRET = SECRET;
  process.env.CRON_SECRET = CRON;
});
beforeEach(() => {
  for (const mock of [mocks.record, mocks.pending, mocks.verify, mocks.dismiss, mocks.deliver, mocks.worker]) mock.mockReset();
  mocks.pending.mockResolvedValue({ id: REPORT, status: "pending" });
  mocks.record.mockResolvedValue(RECORDED);
  mocks.verify.mockResolvedValue({ replayed: false });
  mocks.dismiss.mockResolvedValue({ replayed: false });
  mocks.reports = [{ id: REPORT, notification_status: "failed" }];
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { delete process.env.VERCEL_ENV; });

describe("recording the payment behind a report", () => {
  const payments = () => import("@/app/api/admin/invoices/[id]/payments/route");

  it("closes the report against the ledger row that was just written", async () => {
    const response = await (await payments()).POST(admin({ ...PAYMENT, payment_report_id: REPORT }), context);
    expect(await response.json()).toEqual({ ...RECORDED, report: { resolved: true } });
    expect(mocks.verify).toHaveBeenCalledWith(expect.anything(), ID, REPORT, 71);
  });

  it("leaves reports alone for an ordinary payment, and while a look-alike is still a question", async () => {
    expect(await (await (await payments()).POST(admin(PAYMENT), context)).json()).toMatchObject({ outcome: "recorded", report: null });
    mocks.record.mockResolvedValueOnce({ outcome: "possible_duplicate", matches: [] });
    expect(await (await (await payments()).POST(admin({ ...PAYMENT, payment_report_id: REPORT }), context)).json()).toEqual({ outcome: "possible_duplicate", matches: [], report: null });
    expect(mocks.verify).not.toHaveBeenCalled();
  });

  it("keeps the payment and says so when closing the report fails; the retry closes it without a second ledger write", async () => {
    mocks.verify.mockRejectedValueOnce(new Error("connection reset"));
    const first = await (await payments()).POST(admin({ ...PAYMENT, payment_report_id: REPORT }), context);
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ outcome: "recorded", paymentId: 71, report: { resolved: false, error: "The payment is recorded, but the report could not be closed." } });

    // The same request again: the ledger answers "already recorded" for the same key and row.
    mocks.record.mockResolvedValueOnce({ ...RECORDED, outcome: "already_recorded" });
    const second = await (await payments()).POST(admin({ ...PAYMENT, payment_report_id: REPORT }), context);
    expect(await second.json()).toMatchObject({ outcome: "already_recorded", paymentId: 71, report: { resolved: true } });
    expect(mocks.record.mock.calls.map(([, , input]) => input.idempotency_key)).toEqual([REPORT, REPORT]);
    expect(mocks.verify).toHaveBeenLastCalledWith(expect.anything(), ID, REPORT, 71);
  });

  it("writes no money for a report that is already closed, and checks before it records", async () => {
    mocks.pending.mockRejectedValueOnce(new InvoiceError("payment_report_already_resolved", 409, "This report was already verified. Nothing was recorded."));
    const response = await (await payments()).POST(admin({ ...PAYMENT, payment_report_id: REPORT }), context);
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("Nothing was recorded");
    expect(mocks.record).not.toHaveBeenCalled();
    expect(mocks.verify).not.toHaveBeenCalled();
    expect(mocks.pending).toHaveBeenCalledWith(expect.anything(), ID, REPORT);
  });

  it("uses the report's id as the ledger key whatever key the browser sent", async () => {
    await (await payments()).POST(admin({ ...PAYMENT, idempotency_key: "99999999-9999-4999-8999-999999999999", payment_report_id: REPORT }), context);
    expect(mocks.record.mock.calls[0][2].idempotency_key).toBe(REPORT);
    await (await payments()).POST(admin({ ...PAYMENT, idempotency_key: "99999999-9999-4999-8999-999999999999" }), context);
    expect(mocks.record.mock.calls[1][2].idempotency_key).toBe("99999999-9999-4999-8999-999999999999");
  });

  it("passes on why a report could not be closed", async () => {
    mocks.verify.mockRejectedValueOnce(new InvoiceError("payment_report_already_resolved", 409, "That payment report was already closed. Reload the invoice."));
    const body = await (await (await payments()).POST(admin({ ...PAYMENT, payment_report_id: REPORT }), context)).json();
    expect(body.report).toEqual({ resolved: false, error: "That payment report was already closed. Reload the invoice." });
  });
});

describe("reviewing a report", () => {
  const reports = () => import("@/app/api/admin/invoices/[id]/payment-reports/route");

  it("dismisses, or links to a payment already in the ledger, and records no payment either way", async () => {
    expect((await (await reports()).POST(admin({ action: "dismiss", report_id: REPORT, note: " no transfer " }), context)).status).toBe(200);
    expect(mocks.dismiss).toHaveBeenCalledWith(expect.anything(), ID, REPORT, "no transfer");
    expect((await (await reports()).POST(admin({ action: "link", report_id: REPORT, payment_id: 71 }), context)).status).toBe(200);
    expect(mocks.verify).toHaveBeenCalledWith(expect.anything(), ID, REPORT, 71);
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it("answers the database's refusal with its own status", async () => {
    mocks.verify.mockRejectedValueOnce(new InvoiceError("payment_report_payment_taken", 409, "That payment already verifies another report."));
    const response = await (await reports()).POST(admin({ action: "link", report_id: REPORT, payment_id: 71 }), context);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "payment_report_payment_taken" });
  });

  it("re-sends a notice on request, past the back-off, and never one that already went out", async () => {
    mocks.deliver.mockResolvedValueOnce("sent");
    expect(await (await (await reports()).POST(admin({ action: "retry_notice", report_id: REPORT }), context)).json()).toEqual({ outcome: "sent" });
    expect(mocks.deliver).toHaveBeenCalledWith(expect.anything(), REPORT, { force: true });

    mocks.reports = [{ id: REPORT, notification_status: "sent" }];
    expect(await (await (await reports()).POST(admin({ action: "retry_notice", report_id: REPORT }), context)).json()).toEqual({ outcome: "already_sent" });
    expect(mocks.deliver).toHaveBeenCalledTimes(1);
  });

  it("says plainly when the notice still cannot be sent, or belongs to another invoice", async () => {
    mocks.deliver.mockResolvedValueOnce("failed");
    expect((await (await reports()).POST(admin({ action: "retry_notice", report_id: REPORT }), context)).status).toBe(502);
    mocks.deliver.mockResolvedValueOnce("not_claimed");
    expect((await (await reports()).POST(admin({ action: "retry_notice", report_id: REPORT }), context)).status).toBe(409);
    mocks.reports = [];
    expect((await (await reports()).POST(admin({ action: "retry_notice", report_id: REPORT }), context)).status).toBe(404);
  });
});

describe("the notice worker", () => {
  const worker = () => import("@/app/api/invoice-payment-reports/worker/route");
  const call = (method: "GET" | "POST", headers: Record<string, string> = {}) => new NextRequest("http://localhost/api/invoice-payment-reports/worker", { method, headers });

  it("runs for the scheduler's bearer and for the signed-in photographer, and for nobody else", async () => {
    mocks.worker.mockResolvedValue({ claimed: 1, sent: 1, failed: 0 });
    const { GET, POST } = await worker();
    expect((await GET(call("GET"))).status).toBe(401);
    expect((await GET(call("GET", { authorization: "Bearer wrong" }))).status).toBe(401);
    expect((await GET(call("GET", { authorization: "Bearer " }))).status).toBe(401);
    expect((await GET(call("GET", { cookie: `admin_session=${SECRET}` }))).status).toBe(401);
    expect((await POST(call("POST"))).status).toBe(401);
    expect(mocks.worker).not.toHaveBeenCalled();

    expect(await (await GET(call("GET", { authorization: `Bearer ${CRON}` }))).json()).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect((await POST(call("POST", { cookie: `admin_session=${SECRET}` }))).status).toBe(200);
    expect(mocks.worker).toHaveBeenCalledTimes(2);
  });

  it("refuses to run on a preview deployment, and reports its own failure without detail", async () => {
    const { GET } = await worker();
    process.env.VERCEL_ENV = "preview";
    expect((await GET(call("GET", { authorization: `Bearer ${CRON}` }))).status).toBe(409);
    expect(mocks.worker).not.toHaveBeenCalled();
    delete process.env.VERCEL_ENV;
    mocks.worker.mockRejectedValueOnce(new Error("relation does not exist"));
    const failed = await GET(call("GET", { authorization: `Bearer ${CRON}` }));
    expect(failed.status).toBe(500);
    expect(await failed.json()).toEqual({ error: "worker failed" });
  });

  it("trusts no bearer at all when no secret is configured", async () => {
    vi.resetModules();
    const saved = process.env.CRON_SECRET;
    delete process.env.CRON_SECRET;
    try {
      const { GET } = await worker();
      expect((await GET(call("GET", { authorization: "Bearer " }))).status).toBe(401);
      expect((await GET(call("GET", { authorization: "Bearer undefined" }))).status).toBe(401);
    } finally {
      process.env.CRON_SECRET = saved;
    }
  });
});
