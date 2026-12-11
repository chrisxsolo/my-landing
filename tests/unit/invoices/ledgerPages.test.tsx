import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { InvoicePaymentReportsPanel } from "@/app/admin/invoices/InvoicePaymentReportsPanel";
import type { InvoiceDetailResponse } from "@/app/admin/invoices/invoicesApi";
import { listInvoiceRecords } from "@/lib/invoices/store";
import { loadPaymentReports, pendingReportCounts, publicPaymentReports } from "@/lib/invoices/paymentReports";
import { fakeSupabase } from "../support/fakeSupabase";

it("keeps ledger, installments, lines and rehearsal payments complete across server pages", async () => {
  const rows = [1, 2, 3].map(id => ({ id, position: id, invoice_id: "live", amount_cents: 200, status: "active" }));
  const db = fakeSupabase({
    invoices: [{ id: "live", is_practice: false }, { id: "test", is_practice: true }],
    invoice_items: rows, invoice_schedule: rows, payments: rows,
    invoice_practice_payments: rows.map(r => ({ ...r, invoice_id: "test" })),
  }, { serverCap: 1 });
  const records = await listInvoiceRecords(db.client);
  expect(records).toHaveLength(2);
  expect(records[0].schedule).toHaveLength(3);
  expect(records[0].items).toHaveLength(3);
  expect(records[0].payments).toHaveLength(3);
  expect(records[1].payments.map(p => p.source)).toEqual(["practice", "practice", "practice"]);
});

it("does not hide an old unresolved report behind closed reports or omit pending counts", async () => {
  const closed = Array.from({ length: 51 }, (_, id) => ({ id, status: "dismissed", reported_at: "2026-09-01", invoice_id: "a" }));
  const pending = ["a", "b", "c"].map(invoice_id => ({ id: invoice_id, invoice_id, reported_at: "2026-01-01", status: "pending" }));
  const db = fakeSupabase({ invoice_payment_reports: [...closed, ...pending] }, { serverCap: 2 });
  expect(publicPaymentReports(await loadPaymentReports(db.client, "a")).pending).toHaveLength(1);
  expect((await pendingReportCounts(db.client)).size).toBe(3);
});

it.each([["voided","Payment reversed"], ["active","Verified"], [null,"Payment unavailable"]])(
  "uses the linked payment's current status (%s) in closed report history", (status, label) => {
    const detail = {
      reports: [{ id: "report", status: "verified", payment_id: 1, method: "zelle", amount_cents: 500, reported_at: "2026-09-01" }],
      record: { payments: status ? [{ id: 1, status }] : [] },
    } as unknown as InvoiceDetailResponse;
    const noop = () => undefined;
    const html = renderToStaticMarkup(<InvoicePaymentReportsPanel detail={detail} busy={false}
      on={{ review: noop, dismiss: noop, link: noop, retryNotice: noop }} />);
    expect(html).toContain(label);
    if (status !== "active") expect(html).not.toContain(">Verified<");
  },
);
