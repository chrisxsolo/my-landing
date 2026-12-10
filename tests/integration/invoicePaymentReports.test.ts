// Client payment reports against a real Postgres. A report is a claim: these
// tests prove in the database itself that filing, repeating, racing, linking
// and dismissing one never writes the ledger. Synthetic clients only.

import { beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { anon, service } from "./helpers";
import { claim, code, content, events, file, issued, load, money, payment, prepareReportTests, rawSubmit, refused, settings, TODAY, TOTAL } from "./invoiceReportSupport";
import { INVOICE_PAYMENT_REPORTS_TABLE } from "@/lib/invoices/constants";
import { dismissPaymentReport, loadPaymentReports, pendingReportCounts, requirePendingReport, submitPaymentReport, verifyPaymentReport } from "@/lib/invoices/paymentReports";
import { recordInvoicePayment, reverseInvoicePayment } from "@/lib/invoices/payments";
import { invoiceStanding } from "@/lib/invoices/status";
import { saveInvoiceSettings } from "@/lib/invoices/settings";
import { rotateInvoiceLink, saveInvoice, voidInvoice } from "@/lib/invoices/store";

beforeAll(prepareReportTests);

describe("filing a report", () => {
  it("saves the claim and changes no money, no balance, no booking and no invoice email", async () => {
    const inquiry = await service.from("inquiries").insert({ name: "Synthetic Client", email: "reporter@example.com", message: "Synthetic test inquiry." }).select("id, payment_status").single();
    if (inquiry.error) throw inquiry.error;
    const record = await issued(inquiry.data.id as number);
    const before = await money();
    const { outcome, report } = await file(record, { payer_name: "Synthetic Payer", reference: "ZL-1" });

    expect(outcome).toBe("created");
    expect(report).toMatchObject({ invoice_id: record.invoice.id, method: "zelle", amount_cents: 25000, payer_name: "Synthetic Payer", reference: "ZL-1", status: "pending", payment_id: null, notification_status: "queued", notification_attempts: 0 });
    expect(await money()).toEqual(before);
    const after = await load(record.invoice.id);
    expect(after.payments).toEqual([]);
    expect(after.invoice).toMatchObject({ status: "sent", total_cents: TOTAL, revision: record.invoice.revision });
    expect(invoiceStanding(after.invoice, after.schedule, [], TODAY)).toMatchObject({ paidCents: 0, outstandingCents: TOTAL, settlement: "payment_due", dueNowCents: 25000 });
    const booking = await service.from("inquiries").select("payment_status, booking_confirmed").eq("id", inquiry.data.id).single();
    expect(booking.data?.payment_status).toBe(inquiry.data.payment_status);
    expect(booking.data?.booking_confirmed).not.toBe(true);
    expect((await service.from("invoice_emails").select("id").eq("invoice_id", record.invoice.id)).data).toEqual([]);
    expect((await events(record.invoice.id)).at(-1)).toEqual({ kind: "payment_reported", actor: "client", detail: { report_id: report.id, amount_cents: 25000, method: "zelle" } });
  });

  it("returns the same report for the same key, and refuses the key with different details", async () => {
    const record = await issued();
    const input = claim();
    const first = await submitPaymentReport(service, record, settings, input, TODAY);
    const again = await submitPaymentReport(service, record, settings, input, TODAY);
    expect([first.outcome, again.outcome]).toEqual(["created", "replayed"]);
    expect(again.report.id).toBe(first.report.id);
    expect(await refused(submitPaymentReport(service, record, settings, { ...input, amount: "100.00" }, TODAY))).toBe("payment_report_key_reused");
    expect(await refused(submitPaymentReport(service, record, settings, { ...input, method: "venmo" }, TODAY))).toBe("payment_report_key_reused");
    expect(await loadPaymentReports(service, record.invoice.id)).toHaveLength(1);
  });

  it("files one report when the same request races itself, and one when two tabs report the same payment", async () => {
    const record = await issued();
    const input = claim();
    const sameKey = await Promise.all(Array.from({ length: 6 }, () => submitPaymentReport(service, record, settings, input, TODAY)));
    expect(sameKey.filter((result) => result.outcome === "created")).toHaveLength(1);
    expect(new Set(sameKey.map((result) => result.report.id)).size).toBe(1);

    const other = await issued();
    const twoTabs = await Promise.all(Array.from({ length: 6 }, () => file(other)));
    expect(twoTabs.map((result) => result.outcome).sort()).toEqual(["created", ...Array(5).fill("duplicate_pending")]);
    expect(await loadPaymentReports(service, other.invoice.id)).toHaveLength(1);
    expect((await events(other.invoice.id)).filter((event) => event.kind === "payment_reported")).toHaveLength(1);
  });

  it("takes a second, separate transfer only when the client says so, up to a limit per invoice", async () => {
    const record = await issued();
    expect((await file(record)).outcome).toBe("created");
    expect((await file(record)).outcome).toBe("duplicate_pending");
    expect((await file(record, { separate_transfer: true })).outcome).toBe("created");
    expect((await file(record, { amount: "100.00" })).outcome).toBe("created");
    expect(await refused(file(record, { amount: "50.00" }))).toBe("payment_report_too_many");
    expect(await refused(file(record, { separate_transfer: true }))).toBe("payment_report_too_many");
    expect((await pendingReportCounts(service)).get(record.invoice.id)).toBe(3);
  });

  it("is refused by the database itself for anything that is not an open, payable invoice", async () => {
    const draft = await saveInvoice(service, null, 0, content());
    expect(await rawSubmit(await load(draft.id))).toBe("payment_report_not_payable");

    const record = await issued();
    expect(await rawSubmit(record, { p_invoice_id: randomUUID() })).toBe("invoice_not_found");
    expect(await rawSubmit(record, { p_link_version: record.invoice.link_version + 1 })).toBe("payment_report_link_invalid");
    expect(await rawSubmit(record, { p_idempotency_key: null })).toBe("payment_report_missing_key");
    for (const cents of [0, -100, null]) expect(await rawSubmit(record, { p_amount_cents: cents }), String(cents)).toBe("payment_report_invalid_amount");
    expect(await rawSubmit(record, { p_amount_cents: TOTAL + 1 })).toBe("payment_report_over_balance");
    expect(await rawSubmit(record, { p_payer_name: "x".repeat(121) })).toBe("payment_report_invalid_text");
    expect(await rawSubmit(record, { p_method: "cash" })).toBe("payment_report_method_unavailable");

    await saveInvoiceSettings(service, { ...settings, accepted_methods: ["zelle"] });
    expect(await rawSubmit(record, { p_method: "venmo" })).toBe("payment_report_method_unavailable");
    await saveInvoiceSettings(service, settings);

    await rotateInvoiceLink(service, record.invoice.id);
    expect(await rawSubmit(record)).toBe("payment_report_link_invalid");
    expect(await loadPaymentReports(service, record.invoice.id)).toEqual([]);
  });

  it("is refused once the invoice is settled or void, however the report arrives", async () => {
    const settled = await issued();
    await recordInvoicePayment(service, settled, payment(randomUUID(), "500.00"));
    expect(await rawSubmit(await load(settled.invoice.id))).toBe("payment_report_nothing_owed");
    expect(await refused(file(await load(settled.invoice.id)))).toBe("payment_report_nothing_owed");

    const voided = await issued();
    await voidInvoice(service, voided.invoice.id, "Sent to the wrong client");
    expect(await rawSubmit(await load(voided.invoice.id))).toBe("payment_report_not_payable");

    const partly = await issued();
    await recordInvoicePayment(service, partly, payment(randomUUID(), "400.00"));
    expect(await rawSubmit(await load(partly.invoice.id), { p_amount_cents: 10001 })).toBe("payment_report_over_balance");
    expect(await rawSubmit(await load(partly.invoice.id), { p_amount_cents: 10000 })).toBe("created");
  });

  it("never slips past a payment or a void that lands at the same moment", async () => {
    for (let round = 0; round < 4; round += 1) {
      const record = await issued();
      const [paid, reported] = await Promise.all([
        recordInvoicePayment(service, record, payment(randomUUID(), "500.00")).then(() => "paid", code),
        rawSubmit(record, { p_amount_cents: TOTAL }),
      ]);
      expect(paid).toBe("paid");
      // Either the report was filed first against a real balance, or it met a settled invoice.
      expect(["created", "payment_report_nothing_owed"]).toContain(reported);

      const other = await issued();
      const [voided, late] = await Promise.all([voidInvoice(service, other.invoice.id, "Race").then(() => "void", code), rawSubmit(other)]);
      expect(voided).toBe("void");
      expect(["created", "payment_report_not_payable"]).toContain(late);
    }
  });
});

describe("reviewing a report", () => {
  it("is verified only by a payment the photographer recorded, and that is the only money written", async () => {
    const record = await issued();
    const { report } = await file(record);
    const before = await money();
    // "Review payment": the report's own id is the ledger key, so reviewing twice still writes one row.
    const first = await recordInvoicePayment(service, record, payment(report.id));
    const second = await recordInvoicePayment(service, await load(record.invoice.id), payment(report.id));
    if (first.outcome === "possible_duplicate" || second.outcome === "possible_duplicate") throw new Error("expected a recorded payment");
    expect([first.outcome, second.outcome]).toEqual(["recorded", "already_recorded"]);
    expect(second.paymentId).toBe(first.paymentId);

    const verified = await verifyPaymentReport(service, record.invoice.id, report.id, first.paymentId);
    const replay = await verifyPaymentReport(service, record.invoice.id, report.id, first.paymentId);
    expect(verified).toMatchObject({ replayed: false, report: { status: "verified", payment_id: first.paymentId, reviewed_by: "admin" } });
    expect(replay.replayed).toBe(true);
    const after = await money();
    expect(after).toEqual({ ...before, ledgerRows: before.ledgerRows + 1, ledgerActiveCents: before.ledgerActiveCents + 25000 });
    expect((await events(record.invoice.id)).filter((event) => event.kind === "payment_report_verified")).toHaveLength(1);
    expect(await refused(dismissPaymentReport(service, record.invoice.id, report.id, "changed my mind"))).toBe("payment_report_already_resolved");
    // A stale "Review payment" on a closed report is stopped before any money is written.
    expect(await refused(requirePendingReport(service, record.invoice.id, report.id))).toBe("payment_report_already_resolved");
  });

  it("answers a repeated report with the one it already made, even after that payment settled the invoice", async () => {
    const record = await issued();
    const sent = claim({ amount: "500.00" });
    const first = await submitPaymentReport(service, record, settings, sent, TODAY);
    expect((await requirePendingReport(service, record.invoice.id, first.report.id)).id).toBe(first.report.id);
    const paid = await recordInvoicePayment(service, record, payment(first.report.id, "500.00"));
    if (paid.outcome === "possible_duplicate") throw new Error("expected a recorded payment");
    await verifyPaymentReport(service, record.invoice.id, first.report.id, paid.paymentId);
    // The client's browser never heard the first answer and asks again: same report, nothing new, no refusal.
    const again = await submitPaymentReport(service, await load(record.invoice.id), settings, sent, TODAY);
    expect(again).toMatchObject({ outcome: "replayed", report: { id: first.report.id } });
    expect(await refused(file(await load(record.invoice.id)))).toBe("payment_report_nothing_owed");
    expect(await loadPaymentReports(service, record.invoice.id)).toHaveLength(1);
  });

  it("links to a payment already in the ledger without adding a cent", async () => {
    const record = await issued();
    const recorded = await recordInvoicePayment(service, record, payment(randomUUID()));
    if (recorded.outcome === "possible_duplicate") throw new Error("expected a recorded payment");
    const { report } = await file(await load(record.invoice.id));
    const before = await money();
    await verifyPaymentReport(service, record.invoice.id, report.id, recorded.paymentId);
    expect(await money()).toEqual(before);
    expect((await load(record.invoice.id)).payments).toHaveLength(1);

    // One payment verifies one report.
    const { report: another } = await file(await load(record.invoice.id), { separate_transfer: true });
    expect(await refused(verifyPaymentReport(service, record.invoice.id, another.id, recorded.paymentId))).toBe("payment_report_payment_taken");
  });

  it("refuses a payment from another invoice, a reversed payment, and a report from another invoice", async () => {
    const [mine, theirs] = [await issued(), await issued()];
    const { report } = await file(mine);
    const foreign = await recordInvoicePayment(service, theirs, payment(randomUUID()));
    if (foreign.outcome === "possible_duplicate") throw new Error("expected a recorded payment");
    expect(await refused(verifyPaymentReport(service, mine.invoice.id, report.id, foreign.paymentId))).toBe("payment_report_payment_not_found");
    expect(await refused(verifyPaymentReport(service, theirs.invoice.id, report.id, foreign.paymentId))).toBe("payment_report_not_found");
    expect(await refused(verifyPaymentReport(service, mine.invoice.id, report.id, 999_999_999))).toBe("payment_report_payment_not_found");

    const own = await recordInvoicePayment(service, mine, payment(randomUUID()));
    if (own.outcome === "possible_duplicate") throw new Error("expected a recorded payment");
    await reverseInvoicePayment(service, mine.invoice.id, own.paymentId, "Recorded by mistake");
    expect(await refused(verifyPaymentReport(service, mine.invoice.id, report.id, own.paymentId))).toBe("payment_report_payment_not_active");
    expect((await loadPaymentReports(service, mine.invoice.id))[0]).toMatchObject({ status: "pending", payment_id: null });
  });

  it("dismisses with a reason, changes nothing else, and lets the client report again", async () => {
    const record = await issued();
    const { report } = await file(record);
    const before = await money();
    const dismissed = await dismissPaymentReport(service, record.invoice.id, report.id, "No transfer arrived");
    expect(dismissed.report).toMatchObject({ status: "dismissed", review_note: "No transfer arrived", payment_id: null });
    expect((await dismissPaymentReport(service, record.invoice.id, report.id, "No transfer arrived")).replayed).toBe(true);
    expect(await money()).toEqual(before);
    expect((await events(record.invoice.id)).at(-1)).toMatchObject({ kind: "payment_report_dismissed", actor: "admin", detail: { reason: "No transfer arrived" } });
    expect((await file(record)).outcome).toBe("created");
  });
});

describe("what cannot be reached or removed", () => {
  it("gives the public key no rows, no writes and no functions", async () => {
    const record = await issued();
    const { report } = await file(record);
    const read = await anon.from(INVOICE_PAYMENT_REPORTS_TABLE).select("*").limit(1);
    expect(read.data ?? []).toEqual([]);
    expect(read.error).not.toBeNull();
    const write = await anon.from(INVOICE_PAYMENT_REPORTS_TABLE).insert({ invoice_id: record.invoice.id, idempotency_key: randomUUID(), method: "zelle", amount_cents: 100 });
    expect(write.error).not.toBeNull();
    expect((await anon.from(INVOICE_PAYMENT_REPORTS_TABLE).update({ status: "verified" }).eq("id", report.id)).error).not.toBeNull();

    const calls: [string, Record<string, unknown>][] = [
      ["submit_invoice_payment_report", { p_invoice_id: record.invoice.id, p_link_version: 1, p_idempotency_key: randomUUID(), p_method: "zelle", p_amount_cents: 100, p_payer_name: "", p_reference: "" }],
      ["resolve_invoice_payment_report", { p_invoice_id: record.invoice.id, p_report_id: report.id, p_resolution: "verified", p_payment_id: 1 }],
      ["claim_invoice_payment_report_notifications", { p_report_id: report.id }],
      ["complete_invoice_payment_report_notification", { p_report_id: report.id, p_attempt: 1, p_ok: true }],
      ["tick_invoice_payment_report_worker", {}],
    ];
    for (const [name, args] of calls) expect((await anon.rpc(name, args)).error, name).not.toBeNull();
    expect((await loadPaymentReports(service, record.invoice.id))[0]).toMatchObject({ status: "pending", notification_status: "queued" });
  });

  it("keeps every report: even the server's own key cannot delete one", async () => {
    const { report } = await file(await issued());
    expect((await service.from(INVOICE_PAYMENT_REPORTS_TABLE).delete().eq("id", report.id)).error).not.toBeNull();
    expect(await loadPaymentReports(service, report.invoice_id)).toHaveLength(1);
  });

  it("cannot hold a status the lifecycle does not have, or a payment twice", async () => {
    const { report } = await file(await issued());
    for (const patch of [{ status: "paid" }, { status: "verified" }, { method: "cash" }, { amount_cents: 0 }, { notification_status: "delivered" }]) {
      expect((await service.from(INVOICE_PAYMENT_REPORTS_TABLE).update(patch).eq("id", report.id)).error, JSON.stringify(patch)).not.toBeNull();
    }
  });
});
