// Native invoices against a real Postgres: the rules that must hold even if
// two requests race or a route has a bug live in the database, and are
// tested here. Synthetic clients only.

import { beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { anon, resetDb, service } from "./helpers";
import { INVOICES_TABLE, INVOICE_EVENTS_TABLE, INVOICE_SETTINGS_TABLE, LEDGER_TABLE } from "@/lib/invoices/constants";
import { sendInvoiceEmail, type EmailContext } from "@/lib/invoices/emailSend";
import { InvoiceError } from "@/lib/invoices/errors";
import { blankInvoice } from "@/lib/invoices/fromDraft";
import { computeInvoiceTotals } from "@/lib/invoices/money";
import { attachInvoicePayment, recordInvoicePayment, reverseInvoicePayment } from "@/lib/invoices/payments";
import { retainerSchedule } from "@/lib/invoices/schedule";
import { loadInvoiceSettings, saveInvoiceSettings } from "@/lib/invoices/settings";
import {
  deleteDraftInvoice, issueInvoice, loadInvoiceEmails, loadInvoiceEvents, loadInvoiceRecord, loadUnattachedPayments, recordInvoiceView,
  rotateInvoiceLink, saveInvoice, voidInvoice,
} from "@/lib/invoices/store";
import type { InvoiceContent, InvoiceItemInput, InvoiceRecord, RecordPaymentInput } from "@/lib/invoices/types";

const TODAY = "2027-03-10";

beforeAll(() => resetDb());

const item = (over: Partial<InvoiceItemInput> = {}): InvoiceItemInput => ({
  kind: "package", catalog_key: "engagement", name: "Engagement Session", description: "", quantity: 1, unit_cents: 65000, ...over,
});

function content(over: { items?: InvoiceItemInput[]; inquiryId?: number | null; email?: string } = {}): InvoiceContent {
  const items = over.items ?? [item()];
  const base = blankInvoice(TODAY);
  return {
    fields: {
      ...base.fields, inquiry_id: over.inquiryId ?? null, client_name: "Synthetic Client", client_email: over.email ?? "synthetic@example.com",
      service_key: "engagement", service_label: "Engagement photography", session_date: "2027-06-12", location: "Pier 7, San Francisco", city: "San Francisco",
    },
    items,
    schedule: retainerSchedule(computeInvoiceTotals(items).totalCents, { retainerDue: "2027-03-12", balanceDue: "2027-06-12" }),
  };
}

async function inquiry(email: string): Promise<number> {
  const { data, error } = await service.from("inquiries").insert({ name: "Synthetic Client", email, message: "Synthetic test inquiry." }).select("id").single();
  if (error) throw error;
  return data.id as number;
}

async function issued(over: Parameters<typeof content>[0] = {}): Promise<InvoiceRecord> {
  const saved = await saveInvoice(service, null, 0, content(over));
  await issueInvoice(service, saved.id);
  return (await loadInvoiceRecord(service, saved.id)) as InvoiceRecord;
}

const payment = (amount: string, over: Partial<RecordPaymentInput> = {}): RecordPaymentInput => ({
  idempotency_key: randomUUID(), amount, method: "Zelle", received_on: "2026-12-01", reference: "", note: "",
  confirm_duplicate: true, allow_overpayment: false, ...over,
});

const code = (error: unknown) => (error instanceof InvoiceError ? error.code : `not an InvoiceError: ${String(error)}`);

describe("settings", () => {
  it("start with no payment details, and reminders off", async () => {
    const settings = await loadInvoiceSettings(service);
    expect(settings).toMatchObject({ zelle_recipient: "", venmo_username: "", venmo_link: "", recipient_name: "", reminders_enabled: false });
  });
});

describe("saving", () => {
  it("numbers a new draft and works out its totals from the lines", async () => {
    const saved = await saveInvoice(service, null, 0, content({ items: [item(), item({ kind: "add_on", name: "Additional outfit", quantity: 2, unit_cents: 7500 }), item({ kind: "discount", name: "Returning client", unit_cents: 5000 })] }));
    expect(saved.invoice_number).toBeGreaterThanOrEqual(2001);
    const record = await loadInvoiceRecord(service, saved.id);
    expect(record?.invoice).toMatchObject({ status: "draft", subtotal_cents: 80000, discount_cents: 5000, total_cents: 75000, revision: 1, sent_at: null });
    expect(record?.items.map((row) => row.position)).toEqual([1, 2, 3]);
  });

  it("refuses a save from an editor that is out of date", async () => {
    const saved = await saveInvoice(service, null, 0, content());
    await saveInvoice(service, saved.id, 1, content());
    await expect(saveInvoice(service, saved.id, 1, content())).rejects.toSatisfy((error) => code(error) === "invoice_conflict");
  });

  it("lets a draft hold a schedule that does not add up, but never issues or revises one", async () => {
    const off = { ...content(), schedule: [{ kind: "full" as const, label: "Payment in full", amount_cents: 100, due_date: null }] };
    const draft = await saveInvoice(service, null, 0, off);
    await expect(issueInvoice(service, draft.id)).rejects.toSatisfy((error) => code(error) === "invoice_schedule_mismatch");
    const record = await issued();
    await expect(saveInvoice(service, record.invoice.id, record.invoice.revision, off)).rejects.toSatisfy((error) => code(error) === "invoice_schedule_mismatch");
  });

  it("refuses discounts larger than the items", async () => {
    const over = content({ items: [item(), item({ kind: "discount", name: "Too much", unit_cents: 99999 })] });
    await expect(saveInvoice(service, null, 0, { ...over, schedule: [] })).rejects.toSatisfy((error) => code(error) === "invoice_discount_exceeds_subtotal");
  });
});

describe("issuing", () => {
  it("refuses a line with no name and an invoice marked for review", async () => {
    const unnamed = await saveInvoice(service, null, 0, content({ items: [item(), item({ kind: "custom", name: "", unit_cents: 1000 })] }));
    await expect(issueInvoice(service, unnamed.id)).rejects.toSatisfy((error) => code(error) === "invoice_item_missing_name");
    const flagged = content();
    const review = await saveInvoice(service, null, 0, { ...flagged, fields: { ...flagged.fields, review_reasons: ["Confirm the outfits."] } });
    await expect(issueInvoice(service, review.id)).rejects.toSatisfy((error) => code(error) === "invoice_needs_review");
  });

  it("issues once, with a link that expires, and is safe to repeat", async () => {
    const saved = await saveInvoice(service, null, 0, content());
    expect(await issueInvoice(service, saved.id)).toMatchObject({ already_issued: false });
    expect(await issueInvoice(service, saved.id)).toMatchObject({ already_issued: true });
    const record = await loadInvoiceRecord(service, saved.id);
    expect(record?.invoice.status).toBe("sent");
    expect(new Date(record?.invoice.link_expires_at as string).getTime()).toBeGreaterThan(Date.now() + 300 * 86_400_000);
    expect((await loadInvoiceEvents(service, saved.id)).filter((event) => event.kind === "issued")).toHaveLength(1);
  });

  it("keeps what was sent when an issued invoice is revised", async () => {
    const record = await issued();
    await saveInvoice(service, record.invoice.id, record.invoice.revision, content({ items: [item({ unit_cents: 70000 })] }));
    const revised = (await loadInvoiceEvents(service, record.invoice.id)).find((event) => event.kind === "revised");
    expect(JSON.stringify(revised?.detail)).toContain("65000");
    expect((await loadInvoiceRecord(service, record.invoice.id))?.invoice.total_cents).toBe(70000);
  });

  it("counts views and replaces the link", async () => {
    const record = await issued();
    await recordInvoiceView(service, record.invoice.id);
    await recordInvoiceView(service, record.invoice.id);
    await rotateInvoiceLink(service, record.invoice.id);
    const after = (await loadInvoiceRecord(service, record.invoice.id))?.invoice;
    expect(after).toMatchObject({ view_count: 2, link_version: record.invoice.link_version + 1 });
    expect(after?.first_viewed_at).not.toBeNull();
  });

  it("does not count a view of a draft", async () => {
    const saved = await saveInvoice(service, null, 0, content());
    await recordInvoiceView(service, saved.id);
    expect((await loadInvoiceRecord(service, saved.id))?.invoice.view_count).toBe(0);
  });
});

describe("payments", () => {
  it("cannot be recorded on a draft", async () => {
    const saved = await saveInvoice(service, null, 0, content());
    const draft = (await loadInvoiceRecord(service, saved.id)) as InvoiceRecord;
    await expect(recordInvoicePayment(service, draft, payment("325"))).rejects.toSatisfy((error) => code(error) === "invoice_not_issued");
  });

  it("records one ledger row however many times the same request arrives", async () => {
    const record = await issued();
    const once = payment("325.00", { reference: "ZL-1" });
    const results = await Promise.all([recordInvoicePayment(service, record, once), recordInvoicePayment(service, record, once), recordInvoicePayment(service, record, once)]);
    expect(results.map((result) => result.outcome).sort()).toEqual(["already_recorded", "already_recorded", "recorded"]);
    const after = (await loadInvoiceRecord(service, record.invoice.id)) as InvoiceRecord;
    expect(after.payments).toHaveLength(1);
    expect(after.payments[0]).toMatchObject({ amount_cents: 32500, method: "Zelle", status: "active", payment_type: "deposit_1" });
    expect(after.payments[0].note).toContain(`invoice #${record.invoice.invoice_number}`);
  });

  it("asks before recording a payment that looks like one already in the ledger", async () => {
    const record = await issued({ email: "lookalike@example.com" });
    await recordInvoicePayment(service, record, payment("325"));
    const fresh = (await loadInvoiceRecord(service, record.invoice.id)) as InvoiceRecord;
    const again = await recordInvoicePayment(service, fresh, payment("325", { confirm_duplicate: false }));
    expect(again.outcome).toBe("possible_duplicate");
    expect((await loadInvoiceRecord(service, record.invoice.id))?.payments).toHaveLength(1);
  });

  it("refuses more than the balance unless the photographer allows it", async () => {
    const record = await issued();
    await expect(recordInvoicePayment(service, record, payment("700"))).rejects.toSatisfy((error) => code(error) === "invoice_overpayment");
    const allowed = await recordInvoicePayment(service, record, payment("700", { allow_overpayment: true }));
    expect(allowed).toMatchObject({ outcome: "recorded", paidCents: 70000 });
  });

  it("reverses a payment with a reason, keeping the ledger row and the history", async () => {
    const record = await issued();
    const result = await recordInvoicePayment(service, record, payment("325"));
    if (result.outcome === "possible_duplicate") throw new Error("unexpected duplicate");
    await expect(reverseInvoicePayment(service, record.invoice.id, result.paymentId, " ")).rejects.toSatisfy((error) => code(error) === "invoice_reversal_needs_reason");
    await reverseInvoicePayment(service, record.invoice.id, result.paymentId, "Recorded on the wrong client");
    const after = (await loadInvoiceRecord(service, record.invoice.id)) as InvoiceRecord;
    expect(after.payments).toMatchObject([{ id: result.paymentId, status: "voided" }]);
    await expect(reverseInvoicePayment(service, record.invoice.id, result.paymentId, "again")).rejects.toSatisfy((error) => code(error) === "invoice_payment_not_active");
    const kinds = (await loadInvoiceEvents(service, record.invoice.id)).map((event) => event.kind);
    expect(kinds).toContain("payment_recorded");
    expect(kinds).toContain("payment_voided");
  });

  it("will not let the total drop below what was paid, or void an invoice with money on it", async () => {
    const record = await issued();
    await recordInvoicePayment(service, record, payment("325"));
    const fresh = (await loadInvoiceRecord(service, record.invoice.id)) as InvoiceRecord;
    await expect(saveInvoice(service, fresh.invoice.id, fresh.invoice.revision, content({ items: [item({ unit_cents: 10000 })] })))
      .rejects.toSatisfy((error) => code(error) === "invoice_total_below_paid");
    await expect(voidInvoice(service, fresh.invoice.id, "Client cancelled")).rejects.toSatisfy((error) => code(error) === "invoice_has_payments");
  });

  it("marks the booking paid once the retainer is covered, not before", async () => {
    const inquiryId = await inquiry("booking-paid@example.com");
    const record = await issued({ inquiryId, email: "booking-paid@example.com" });
    const partial = await recordInvoicePayment(service, record, payment("100"));
    expect(partial).toMatchObject({ outcome: "recorded", bookingUpdated: false });
    const fresh = (await loadInvoiceRecord(service, record.invoice.id)) as InvoiceRecord;
    const rest = await recordInvoicePayment(service, fresh, payment("225", { received_on: "2026-12-02" }));
    expect(rest).toMatchObject({ outcome: "recorded", bookingUpdated: true });
    const { data } = await service.from("inquiries").select("payment_status,invoice_sent_at").eq("id", inquiryId).single();
    expect(data?.payment_status).toBe("paid");
    expect(data?.invoice_sent_at).not.toBeNull();
  });

  it("attaches a new ledger payment to the booking's one open invoice, and an old one only when asked", async () => {
    const inquiryId = await inquiry("ledger@example.com");
    const before = await service.from(LEDGER_TABLE).insert({
      inquiry_id: inquiryId, client_name: "Synthetic Client", client_email: "ledger@example.com", amount: "$100.00", amount_cents: 10000,
      method: "Venmo", payment_type: "deposit_1", source: "auto", status: "active", paid_at: "2026-11-20T12:00:00Z",
    }).select("id,invoice_id").single();
    expect(before.error).toBeNull();
    const record = await issued({ inquiryId, email: "ledger@example.com" });
    expect((await loadInvoiceRecord(service, record.invoice.id))?.payments).toEqual([]);
    expect((await loadUnattachedPayments(service, inquiryId)).map((row) => row.id)).toEqual([before.data?.id]);

    await attachInvoicePayment(service, record.invoice.id, before.data?.id as number);
    const later = await service.from(LEDGER_TABLE).insert({
      inquiry_id: inquiryId, client_name: "Synthetic Client", client_email: "ledger@example.com", amount: "$225.00", amount_cents: 22500,
      method: "Zelle", payment_type: "deposit_1", source: "pass1", status: "active", paid_at: "2026-12-03T12:00:00Z",
    }).select("id,invoice_id").single();
    expect(later.data?.invoice_id).toBe(record.invoice.id);
    const after = (await loadInvoiceRecord(service, record.invoice.id)) as InvoiceRecord;
    expect(after.payments.map((row) => row.amount_cents)).toEqual([10000, 22500]);
  });

  it("refuses to attach another booking's payment", async () => {
    const mine = await inquiry("mine@example.com");
    const theirs = await inquiry("theirs@example.com");
    const record = await issued({ inquiryId: mine, email: "mine@example.com" });
    const other = await service.from(LEDGER_TABLE).insert({
      inquiry_id: theirs, client_name: "Other Client", client_email: "theirs@example.com", amount: "$50.00", amount_cents: 5000,
      method: "Venmo", payment_type: "other", source: "auto", status: "active", paid_at: "2026-11-21T12:00:00Z",
    }).select("id").single();
    await expect(attachInvoicePayment(service, record.invoice.id, other.data?.id as number)).rejects.toSatisfy((error) => code(error) === "invoice_payment_other_booking");
  });
});

describe("what cannot be undone or reached", () => {
  it("deletes a draft, never an invoice that was sent", async () => {
    const draft = await saveInvoice(service, null, 0, content());
    await deleteDraftInvoice(service, draft.id);
    expect(await loadInvoiceRecord(service, draft.id)).toBeNull();
    const record = await issued();
    await expect(deleteDraftInvoice(service, record.invoice.id)).rejects.toSatisfy((error) => code(error) === "invoice_issued_cannot_be_deleted");
    await voidInvoice(service, record.invoice.id, "Sent to the wrong client");
    await expect(deleteDraftInvoice(service, record.invoice.id)).rejects.toSatisfy((error) => code(error) === "invoice_issued_cannot_be_deleted");
    expect((await loadInvoiceRecord(service, record.invoice.id))?.invoice).toMatchObject({ status: "void", void_reason: "Sent to the wrong client" });
  });

  it("keeps the history append-only, even for the server's own key", async () => {
    const record = await issued();
    const edit = await service.from(INVOICE_EVENTS_TABLE).update({ kind: "tampered" }).eq("invoice_id", record.invoice.id);
    const remove = await service.from(INVOICE_EVENTS_TABLE).delete().eq("invoice_id", record.invoice.id);
    expect(edit.error).not.toBeNull();
    expect(remove.error).not.toBeNull();
    expect((await loadInvoiceEvents(service, record.invoice.id)).some((event) => event.kind === "tampered")).toBe(false);
  });

  it("gives the public key nothing: no rows, no functions", async () => {
    const record = await issued();
    for (const table of [INVOICES_TABLE, INVOICE_EVENTS_TABLE, INVOICE_SETTINGS_TABLE, "invoice_items", "invoice_schedule", "invoice_emails"]) {
      const read = await anon.from(table).select("*").limit(1);
      expect(read.data ?? [], table).toEqual([]);
      expect(read.error, table).not.toBeNull();
    }
    const call = await anon.rpc("record_invoice_payment", {
      p_invoice_id: record.invoice.id, p_amount_cents: 100, p_method: "Zelle", p_paid_at: "2026-12-01T12:00:00Z", p_payment_type: "other",
      p_note: "", p_fingerprint: "x", p_source_txn_id: "x", p_allow_overpayment: false, p_actor: "anon",
    });
    expect(call.error).not.toBeNull();
    expect((await anon.rpc("record_invoice_view", { p_id: record.invoice.id })).error).not.toBeNull();
    expect((await anon.rpc("invoice_document", { p_id: record.invoice.id })).error).not.toBeNull();
  });
});

describe("emails", () => {
  it("sends one email when the same request races itself", async () => {
    process.env.CLIENT_LINK_SECRET = "integration-test-secret";
    process.env.INVOICE_EMAILS_LIVE = "true";
    await saveInvoiceSettings(service, { ...(await loadInvoiceSettings(service)), accepted_methods: ["zelle"], zelle_recipient: "pay@example.com" });
    const record = await issued({ email: "race@example.com" });
    let gmailCalls = 0;
    const context: EmailContext = {
      db: service, today: TODAY, origin: "http://localhost:3000",
      gmail: {
        tokens: async () => ({ access_token: "t", refresh_token: "r", expiry_date: 0, email: "studio@example.com" }),
        fetch: (async () => {
          gmailCalls += 1;
          await new Promise((resolve) => setTimeout(resolve, 150));
          return new Response(JSON.stringify({ id: "gmail-1" }), { status: 200 });
        }) as typeof fetch,
      },
    };
    const send = () => sendInvoiceEmail(context, record, { kind: "invoice", idempotency_key: randomUUID(), subject: "Invoice", message: "Hi", confirm_resend: false });
    const key = randomUUID();
    const sameRequest = () => sendInvoiceEmail(context, record, { kind: "invoice", idempotency_key: key, subject: "Invoice", message: "Hi", confirm_resend: false });
    const results = await Promise.allSettled([sameRequest(), sameRequest(), sameRequest()]);
    expect(gmailCalls).toBe(1);
    expect(results.filter((result) => result.status === "fulfilled" && result.value.outcome === "sent")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected").every((result) => code((result as PromiseRejectedResult).reason) === "invoice_email_in_progress")).toBe(true);

    expect(await sameRequest()).toMatchObject({ outcome: "already_sent" });
    expect(await send()).toMatchObject({ outcome: "confirm_resend" });
    expect(gmailCalls).toBe(1);
    expect((await loadInvoiceEmails(service, record.invoice.id)).map((email) => email.status)).toEqual(["sent"]);
  });
});
