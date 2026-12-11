import { expect, it } from "vitest";
import { INVOICE_PAYMENT_REPORTS_TABLE } from "@/lib/invoices/constants";
import {
  paymentReportNoticeSnapshot, preparePaymentReportNoticeAttempt, NoticeSnapshotHold,
} from "@/lib/invoices/paymentReportNoticeSnapshot";
import type { InvoicePaymentReportRow } from "@/lib/invoices/types";
import { fakeSupabase, type FakeOptions } from "../support/fakeSupabase";
const content = {
  subject: "Reported payment", html: "<p>Unverified payment</p>", text: "Unverified payment",
  headers: { "X-Notice": "payment-report" }, from: "Studio <studio@example.com>", to: ["owner@example.com"],
};
function fixture(options: FakeOptions = {}) {
  const report = {
    id: "report", notification_status: "sending", notification_attempts: 1,
    notification_snapshot: null, notification_lease_until: new Date(Date.now() + 120_000).toISOString(),
  } as InvoicePaymentReportRow;
  const fake = fakeSupabase({ [INVOICE_PAYMENT_REPORTS_TABLE]: [{ ...report }] }, options);
  return { report, fake, stored: fake.tables[INVOICE_PAYMENT_REPORTS_TABLE][0] };
}

it("can retry after the frozen-payload write fails, because no provider call started", async () => {
  const options: FakeOptions = {};
  const { fake, report, stored } = fixture(options);
  const prepared = await preparePaymentReportNoticeAttempt(fake.client, report);
  options.failWrite = { table: INVOICE_PAYMENT_REPORTS_TABLE, kind: "update" };
  await expect(paymentReportNoticeSnapshot(fake.client, prepared, async () => content)).rejects.toThrow();
  expect(stored.notification_snapshot).toEqual({ version: 1, state: "not_started" });
  options.failWrite = null;
  stored.notification_attempts = 2;
  const retry = await paymentReportNoticeSnapshot(fake.client, { ...prepared, notification_attempts: 2 }, async () => content);
  expect(retry).toMatchObject(content);
  expect(retry.first_attempt_at).toBeTruthy();
});

it("reads the persisted winner instead of replacing a payload frozen by another caller", async () => {
  const { fake, report, stored } = fixture();
  const prepared = await preparePaymentReportNoticeAttempt(fake.client, report);
  const winner = { ...content, text: "The first payload", version: 1, first_attempt_at: new Date().toISOString() };
  const actual = await paymentReportNoticeSnapshot(fake.client, prepared, async () => {
    stored.notification_snapshot = winner;
    // The fake query builder indexes filter keys literally; expose the JSON path used by PostgREST.
    stored["notification_snapshot->>first_attempt_at"] = winner.first_attempt_at;
    return content;
  });
  expect(actual).toEqual(winner);
  expect(fake.ops.at(-1)?.matched).toEqual([]);
});

it("does not replace the payload after the claim changes during preparation", async () => {
  const { fake, report, stored } = fixture();
  const prepared = await preparePaymentReportNoticeAttempt(fake.client, report);
  await expect(paymentReportNoticeSnapshot(fake.client, prepared, async () => {
    stored.notification_attempts = 2;
    return content;
  })).rejects.toThrow("claim changed");
  expect(stored.notification_snapshot).toEqual({ version: 1, state: "not_started" });
});

it("holds malformed saved snapshots and rejects unexpected credential fields", async () => {
  const { fake, report } = fixture();
  await expect(preparePaymentReportNoticeAttempt(fake.client, {
    ...report, notification_snapshot: { ...content, version: 1, first_attempt_at: new Date().toISOString(), apiKey: "must-not-store" },
  })).rejects.toBeInstanceOf(NoticeSnapshotHold);
});
