// The admin's calls to the invoice routes. A refused request must never read
// as a success: "Email sent" or "Payment recorded" may only follow a 2xx.

import { afterEach, describe, expect, it, vi } from "vitest";
import { InvoiceApiError, invoicesApi } from "@/app/admin/invoices/invoicesApi";

const ID = "11111111-1111-4111-8111-111111111111";
const answer = (status: number, body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));
const email = { kind: "invoice" as const, idempotency_key: ID, subject: "s", message: "m", confirm_resend: false };
const payment = { idempotency_key: ID, amount: "400.00", method: "Zelle" as const, received_on: "2027-03-10", reference: "", note: "", confirm_duplicate: false, allow_overpayment: false };

afterEach(() => vi.unstubAllGlobals());

describe("invoice admin API", () => {
  it.each([400, 401, 403, 404, 409, 429, 500, 502])("treats a %i from the email route as a failure", async (status) => {
    answer(status, { error: "Gmail is not connected. Nothing was sent.", code: "invoice_email_no_gmail" });
    const failure = await invoicesApi.sendEmail(ID, email).then(() => null, (error: unknown) => error);
    expect(failure).toBeInstanceOf(InvoiceApiError);
    expect(failure).toMatchObject({ status, code: "invoice_email_no_gmail", message: "Gmail is not connected. Nothing was sent." });
  });

  it.each([400, 409, 500])("treats a %i from the payments route as a failure", async (status) => {
    answer(status, { error: "That is more than is owed.", code: "invoice_overpayment" });
    await expect(invoicesApi.recordPayment(ID, payment)).rejects.toMatchObject({ status, code: "invoice_overpayment" });
  });

  it("passes on the questions the server asks back", async () => {
    answer(200, { outcome: "confirm_resend", lastSentAt: "2027-03-10T19:00:00Z", to: "ana@example.com" });
    expect(await invoicesApi.sendEmail(ID, email)).toMatchObject({ outcome: "confirm_resend" });
    answer(200, { outcome: "possible_duplicate", matches: [] });
    expect(await invoicesApi.recordPayment(ID, payment)).toMatchObject({ outcome: "possible_duplicate" });
  });

  it("fails plainly when the server answers with something that is not JSON", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>502</html>", { status: 502 })));
    await expect(invoicesApi.list()).rejects.toMatchObject({ status: 502, message: "The request failed. Nothing was changed." });
  });
});

describe("payment reports in the admin", () => {
  const REPORT = "44444444-4444-4444-8444-444444444444";
  const sent = () => {
    const [url, init] = (fetch as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls.at(-1) as [string, RequestInit];
    return { url, body: JSON.parse(String(init.body)) };
  };

  it("sends the report with the payment it was reviewed from, and nothing extra for an ordinary payment", async () => {
    answer(200, { outcome: "recorded", paymentId: 71, paidCents: 40000, bookingUpdated: false, bookingFailed: [], report: { resolved: true } });
    expect(await invoicesApi.recordPayment(ID, payment, REPORT)).toMatchObject({ outcome: "recorded", report: { resolved: true } });
    expect(sent()).toMatchObject({ url: `/api/admin/invoices/${ID}/payments`, body: { action: "record", payment_report_id: REPORT } });
    await invoicesApi.recordPayment(ID, payment);
    expect(sent().body.payment_report_id).toBeNull();
  });

  it("dismisses, links and re-sends through the report route, and treats a refusal as a failure", async () => {
    answer(200, { replayed: false });
    await invoicesApi.dismissReport(ID, REPORT, "no transfer");
    expect(sent()).toEqual({ url: `/api/admin/invoices/${ID}/payment-reports`, body: { action: "dismiss", report_id: REPORT, note: "no transfer" } });
    await invoicesApi.linkReport(ID, REPORT, 71);
    expect(sent().body).toEqual({ action: "link", report_id: REPORT, payment_id: 71 });
    answer(502, { error: "The notice could not be sent. The report is still saved here.", code: "payment_report_notice_failed" });
    await expect(invoicesApi.retryReportNotice(ID, REPORT)).rejects.toMatchObject({ status: 502, code: "payment_report_notice_failed" });
  });
});
