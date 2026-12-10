// The studio's "client reported a payment" notice against a real Postgres:
// claimed by one worker at a time, retried with a back-off, retired after the
// last attempt, and never sent for a report that is already closed.

import { beforeAll, describe, expect, it } from "vitest";
import { service } from "./helpers";
import { events, file, issued, prepareReportTests, sqlScalar } from "./invoiceReportSupport";
import { INVOICE_EVENTS_TABLE, INVOICE_PAYMENT_REPORTS_TABLE } from "@/lib/invoices/constants";
import { deliverPaymentReportNotice, NOTICE_MAX_ATTEMPTS, runPaymentReportNoticeWorker, type NoticeDeps } from "@/lib/invoices/paymentReportNotifications";
import { dismissPaymentReport } from "@/lib/invoices/paymentReports";
import type { InvoicePaymentReportRow } from "@/lib/invoices/types";

beforeAll(prepareReportTests);

describe("the studio notice", () => {
  const rpc = async <T>(name: string, args: Record<string, unknown>) => {
    const { data, error } = await service.rpc(name, args);
    if (error) throw new Error(error.message);
    return data as T;
  };
  const claimNotice = (reportId: string, over: Record<string, unknown> = {}) =>
    rpc<InvoicePaymentReportRow[]>("claim_invoice_payment_report_notifications", { p_report_id: reportId, p_limit: 1, p_lease_seconds: 120, p_max_attempts: NOTICE_MAX_ATTEMPTS, p_force: false, ...over });
  const settle = (reportId: string, attempt: number, ok: boolean, over: Record<string, unknown> = {}) =>
    rpc<{ settled: boolean; status?: string }>("complete_invoice_payment_report_notification", { p_report_id: reportId, p_attempt: attempt, p_ok: ok, p_provider_id: ok ? "re_test" : null, p_error: ok ? null : "provider said no", p_retry_seconds: 0, p_max_attempts: NOTICE_MAX_ATTEMPTS, ...over });
  const current = async (reportId: string) => (await service.from(INVOICE_PAYMENT_REPORTS_TABLE).select("*").eq("id", reportId).single()).data as InvoicePaymentReportRow;
  const live: NoticeDeps = { live: () => true, config: () => ({ apiKey: "k", from: "Studio <studio@example.com>", to: ["owner@example.com"] }) };

  it("is claimed by exactly one of many workers, and sent once", async () => {
    const { report } = await file(await issued());
    const claims = await Promise.all(Array.from({ length: 8 }, () => claimNotice(report.id)));
    expect(claims.filter((rows) => rows.length === 1)).toHaveLength(1);
    expect(await current(report.id)).toMatchObject({ notification_status: "sending", notification_attempts: 1 });

    expect(await settle(report.id, 1, true)).toMatchObject({ settled: true, status: "sent" });
    expect(await settle(report.id, 1, true)).toEqual({ settled: false });
    expect(await current(report.id)).toMatchObject({ notification_status: "sent", notification_provider_id: "re_test", notification_error: null });
    expect(await claimNotice(report.id)).toEqual([]);
    expect(await claimNotice(report.id, { p_force: true })).toEqual([]);
    const { data } = await service.from(INVOICE_EVENTS_TABLE).select("kind").eq("invoice_id", report.invoice_id).eq("kind", "payment_report_notified");
    expect(data).toHaveLength(1);
  });

  it("delivers once when the save-time send and the retry worker run together", async () => {
    const { report } = await file(await issued());
    let sends = 0;
    const deps: NoticeDeps = { ...live, send: async () => { sends += 1; await new Promise((resolve) => setTimeout(resolve, 100)); return { ok: true, providerId: "re_once" }; } };
    const outcomes = await Promise.all([
      deliverPaymentReportNotice(service, report.id, {}, deps), deliverPaymentReportNotice(service, report.id, {}, deps),
      deliverPaymentReportNotice(service, report.id, {}, deps),
    ]);
    expect(outcomes.sort()).toEqual(["not_claimed", "not_claimed", "sent"]);
    expect(sends).toBe(1);
    expect(await current(report.id)).toMatchObject({ notification_status: "sent", notification_provider_id: "re_once" });
  });

  it("waits out the back-off after a failure, then tries again, and gives up after the last attempt", async () => {
    const { report } = await file(await issued());
    await claimNotice(report.id);
    expect(await settle(report.id, 1, false, { p_retry_seconds: 3600 })).toMatchObject({ settled: true, status: "failed" });
    expect(await current(report.id)).toMatchObject({ notification_status: "failed", notification_error: "provider said no", notification_lease_until: null });
    expect(await claimNotice(report.id)).toEqual([]);
    // The photographer's Retry does not wait.
    expect(await claimNotice(report.id, { p_force: true })).toHaveLength(1);

    for (let attempt = 2; attempt < NOTICE_MAX_ATTEMPTS; attempt += 1) {
      await settle(report.id, attempt, false);
      expect(await claimNotice(report.id)).toHaveLength(1);
    }
    expect(await settle(report.id, NOTICE_MAX_ATTEMPTS, false)).toMatchObject({ settled: true, status: "exhausted" });
    expect(await claimNotice(report.id)).toEqual([]);
    const { data } = await service.from(INVOICE_EVENTS_TABLE).select("kind").eq("invoice_id", report.invoice_id).eq("kind", "payment_report_notice_failed");
    expect(data).toHaveLength(1);
    // Exhausted is not the end: a person can still send it, and a real delivery is recorded.
    const [forced] = await claimNotice(report.id, { p_force: true });
    expect(forced.notification_attempts).toBe(NOTICE_MAX_ATTEMPTS + 1);
    expect(await settle(report.id, forced.notification_attempts, true)).toMatchObject({ status: "sent" });
  });

  it("picks a notice up again after a worker dies mid-send, and never lets a late failure undo a delivery", async () => {
    const { report } = await file(await issued());
    await claimNotice(report.id);
    expect(await claimNotice(report.id)).toEqual([]);
    // The worker crashed: its lease runs out.
    await service.from(INVOICE_PAYMENT_REPORTS_TABLE).update({ notification_lease_until: "2020-01-01T00:00:00Z" }).eq("id", report.id);
    const [second] = await claimNotice(report.id);
    expect(second.notification_attempts).toBe(2);

    // The first worker was only slow. Its failure is stale and ignored; its success would still count.
    expect(await settle(report.id, 1, false)).toEqual({ settled: false });
    expect(await current(report.id)).toMatchObject({ notification_status: "sending", notification_attempts: 2 });
    expect(await settle(report.id, 1, true)).toMatchObject({ settled: true, status: "sent" });
    expect(await settle(report.id, 2, false)).toEqual({ settled: false });
    expect((await current(report.id)).notification_status).toBe("sent");
  });

  it("retires a notice whose last allowed attempt never finished, and skips reports that are already closed", async () => {
    const { report } = await file(await issued());
    await service.from(INVOICE_PAYMENT_REPORTS_TABLE).update({ notification_status: "sending", notification_attempts: NOTICE_MAX_ATTEMPTS, notification_lease_until: "2020-01-01T00:00:00Z" }).eq("id", report.id);
    expect(await claimNotice(report.id)).toEqual([]);
    expect(await current(report.id)).toMatchObject({ notification_status: "exhausted", notification_error: "The last attempt did not finish." });
    expect((await events(report.invoice_id)).filter((event) => event.kind === "payment_report_notice_failed")).toHaveLength(1);
    // Asked again, it is not retired twice.
    expect(await claimNotice(report.id)).toEqual([]);
    expect((await events(report.invoice_id)).filter((event) => event.kind === "payment_report_notice_failed")).toHaveLength(1);

    const { report: closed } = await file(await issued());
    await dismissPaymentReport(service, closed.invoice_id, closed.id, "");
    expect(await claimNotice(closed.id)).toEqual([]);
    expect(await claimNotice(closed.id, { p_force: true })).toEqual([]);
  });

  it("settles a notice while the photographer closes the same report, with neither waiting on the other forever", async () => {
    const filed = await Promise.all(Array.from({ length: 8 }, async () => (await file(await issued())).report));
    const claimed = await Promise.all(filed.map(async (report) => (await claimNotice(report.id))[0]));
    const outcomes = await Promise.allSettled(claimed.flatMap((report) => [
      settle(report.id, report.notification_attempts, true),
      dismissPaymentReport(service, report.invoice_id, report.id, "synthetic"),
    ]));
    expect(outcomes.filter((outcome) => outcome.status === "rejected")).toEqual([]);
    for (const report of filed) expect(await current(report.id)).toMatchObject({ status: "dismissed", notification_status: "sent" });
  });

  it("keeps the report and its reason when email is not set up, and the worker sends it once it is", async () => {
    const { report } = await file(await issued());
    expect(await deliverPaymentReportNotice(service, report.id, {}, { ...live, config: () => null })).toBe("failed");
    expect(await current(report.id)).toMatchObject({ status: "pending", notification_status: "failed", notification_attempts: 1 });
    expect((await current(report.id)).notification_error).toContain("Email is not set up");

    await service.from(INVOICE_PAYMENT_REPORTS_TABLE).update({ notification_next_attempt_at: "2020-01-01T00:00:00Z" }).eq("id", report.id);
    const sent: string[] = [];
    const summary = await runPaymentReportNoticeWorker(service, { ...live, send: async (email, key) => { if (key.includes(report.id)) sent.push(email.subject); return { ok: true, providerId: "re_worker" }; } });
    expect(summary.failed).toBe(0);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/^Client reported payment — verification needed · Invoice #\d+$/);
    expect((await current(report.id)).notification_status).toBe("sent");
  });

  it("is nudged by a scheduler tick that only the database itself can run, and that stays quiet with no worker address stored", async () => {
    expect((await service.rpc("tick_invoice_payment_report_worker")).error?.code).toBe("42501");
    // A notice is due right now, but this database has no Vault entry for the worker: no request is made.
    await file(await issued());
    expect(Number(sqlScalar("select count(*) from public.invoice_payment_reports where status = 'pending' and notification_status in ('queued', 'failed')"))).toBeGreaterThan(0);
    expect(sqlScalar("select coalesce(public.tick_invoice_payment_report_worker()::text, 'no request')")).toBe("no request");
    expect(sqlScalar("select schedule from cron.job where jobname = 'invoice-payment-report-tick'")).toBe("*/2 * * * *");
  });
});
