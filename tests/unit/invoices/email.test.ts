// Invoice emails: what they say comes from the invoice document, nothing a
// client typed can become markup or a header, and nothing leaves without an
// explicit, one-time request. Gmail is faked; no message is ever sent here.

import { beforeEach, describe, expect, it } from "vitest";
import { INVOICES_TABLE, INVOICE_EMAILS_TABLE, INVOICE_EVENTS_TABLE, INVOICE_ITEMS_TABLE, INVOICE_SCHEDULE_TABLE, INVOICE_SETTINGS_TABLE, LEDGER_TABLE } from "@/lib/invoices/constants";
import type { InvoiceDocument } from "@/lib/invoices/document";
import { buildInvoiceEmail, escapeHtml, invoiceEmailDraft } from "@/lib/invoices/email";
import { previewInvoiceEmail, sendInvoiceEmail, type EmailContext, type SendEmailInput } from "@/lib/invoices/emailSend";
import { InvoiceError } from "@/lib/invoices/errors";
import { rawMimeMessage } from "@/lib/invoices/mime";
import type { InvoiceRecord } from "@/lib/invoices/types";
import { fakeSupabase, type FakeOptions, type FakeSupabase } from "../support/fakeSupabase";

const ID = "11111111-1111-4111-8111-111111111111";
const KEY = "22222222-2222-4222-8222-222222222222";
const STUDIO = "studio@example.com";

const doc = (over: Partial<InvoiceDocument> = {}): InvoiceDocument => ({
  number: 2001, status: "unpaid", statusLabel: "Unpaid", preview: false, practice: false,
  business: { name: "SoloXSnaps", contactEmail: STUDIO, contactPhone: "", bannerImageUrl: "" },
  client: { name: "Ana Synthetic", firstName: "Ana" }, issueDate: "2027-03-10", dueDate: "2027-06-12",
  session: { service: "Engagement photography", date: "2027-06-12", time: "", location: "Pier 7, San Francisco" },
  lines: [], subtotalCents: 65000, discountCents: 0, taxCents: 0, totalCents: 65000, paidCents: 0, outstandingCents: 65000, payments: [],
  settlement: "payment_due", next: { label: "Initial retainer", amountCents: 32500, dueDate: "2027-03-12" }, notes: "", instructions: { methods: [], note: "", reference: "" },
  ...over,
});

describe("email content", () => {
  it("uses Pixieset's familiar subject and names what is due", () => {
    const draft = invoiceEmailDraft(doc(), "invoice");
    expect(draft.subject).toBe("Invoice #2001 from SoloXSnaps");
    expect(draft.message).toContain("Hi Ana,");
    expect(draft.message).toContain("$325.00 is due by March 12, 2027.");
  });

  it("names the session once, even when the service is already called a session", () => {
    const withService = (service: string) => invoiceEmailDraft(doc({ session: { ...doc().session, service } }), "invoice").message;
    expect(withService("Engagement photography")).toContain("for your engagement photography session.");
    expect(withService("Practice session")).toContain("for your practice session.");
    expect(withService("Family Session ")).toContain("for your family session.");
    expect(withService("Practice session")).not.toMatch(/session session/i);
    expect(withService("")).toContain("Here is your invoice from SoloXSnaps.");
  });

  it("writes a reminder and a receipt from the same numbers", () => {
    expect(invoiceEmailDraft(doc(), "reminder").subject).toBe("Reminder: invoice #2001 from SoloXSnaps");
    const receipt = invoiceEmailDraft(doc({ paidCents: 32500, outstandingCents: 32500 }), "receipt");
    expect(receipt.message).toContain("Paid so far: $325.00. Remaining: $325.00.");
    expect(invoiceEmailDraft(doc({ paidCents: 65000, outstandingCents: 0, next: null, settlement: "settled" }), "receipt").message).toContain("paid in full");
    // "Paid in full" is said only for a settled invoice: a missing next payment alone never means paid.
    const unsettled = invoiceEmailDraft(doc({ paidCents: 32500, outstandingCents: 32500, next: null, settlement: "schedule_missing" }), "receipt").message;
    expect(unsettled).toContain("Remaining: $325.00.");
    expect(unsettled).not.toContain("paid in full");
    expect(invoiceEmailDraft(doc({ totalCents: 0, paidCents: 0, outstandingCents: 0, next: null, settlement: "nothing_due" }), "receipt").message).not.toContain("paid in full");
  });

  it("escapes everything a person typed", () => {
    const hostile = doc({ business: { name: "Solo<script>X", contactEmail: STUDIO, contactPhone: "", bannerImageUrl: "" } });
    const email = buildInvoiceEmail(hostile, { kind: "invoice", subject: "s", message: "Hi <img src=x onerror=alert(1)>\n\nBye & thanks" }, "ana@example.com", "https://example.com/invoice/abc\"><script>");
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<img src=x");
    expect(email.html).toContain("Bye &amp; thanks");
    expect(email.html).toContain("Solo&lt;script&gt;X");
    expect(escapeHtml(`<a href="x">'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&lt;/a&gt;");
  });

  it("links to the invoice and carries a plain-text copy", () => {
    const email = buildInvoiceEmail(doc(), invoiceEmailDraft(doc(), "invoice"), "ana@example.com", "https://www.soloxsnaps.com/invoice/tok");
    expect(email.html).toContain('href="https://www.soloxsnaps.com/invoice/tok"');
    expect(email.text).toContain("View invoice: https://www.soloxsnaps.com/invoice/tok");
    expect(email.text).toContain("Initial retainer: $325.00 · due March 12, 2027");
  });

  it("cannot have a header injected through the subject, the name or the address", () => {
    const raw = rawMimeMessage({ fromName: "Solo\r\nBcc: evil@example.com", fromEmail: STUDIO, to: "ana@example.com\r\nBcc: evil@example.com", subject: "Hi\r\nBcc: evil@example.com", html: "<p>x</p>", text: "x" });
    const message = Buffer.from(raw, "base64url").toString("utf8");
    const headers = message.split("\r\n\r\n")[0].split("\r\n");
    expect(headers.filter((line) => /^bcc:/i.test(line))).toEqual([]);
    expect(headers).toHaveLength(5);
    expect(message).toContain("Content-Type: multipart/alternative");
  });
});

// ── Sending ──────────────────────────────────────────────────────────────────

const SETTINGS = {
  id: 1, business_name: "SoloXSnaps", contact_email: STUDIO, contact_phone: "", banner_image_url: "", accepted_methods: ["zelle"],
  recipient_name: "Synthetic Owner", zelle_recipient: "pay@example.com", zelle_qr_url: "", venmo_username: "", venmo_link: "", venmo_qr_url: "",
  payment_instructions: "", reference_instructions: "", default_tax_rate_bps: 0, retainer_due_days: 2, reminders_enabled: false,
};

function invoiceRow(over: Record<string, unknown> = {}) {
  return {
    id: ID, invoice_number: 2001, status: "sent", currency: "USD", inquiry_id: null, client_session_id: null, client_name: "Ana Synthetic",
    client_email: "ana@example.com", client_phone: "", service_key: "engagement", service_label: "Engagement photography", session_date: "2027-06-12",
    session_time: "", location: "Pier 7, San Francisco", city: "San Francisco", county: "", issue_date: "2027-03-10", due_date: "2027-06-12", notes: "",
    internal_notes: "", tax_rate_bps: 0, subtotal_cents: 65000, discount_cents: 0, tax_cents: 0, total_cents: 65000, review_reasons: [], pricing_snapshot: null,
    link_version: 1, link_expires_at: null, sent_at: "2027-03-10T19:00:00Z", first_viewed_at: null, last_viewed_at: null, view_count: 0, voided_at: null,
    void_reason: null, revision: 2, created_at: "2027-03-10T18:00:00Z", updated_at: "2027-03-10T19:00:00Z", ...over,
  };
}

interface Harness { fake: FakeSupabase; context: EmailContext; record: InvoiceRecord; sent: { to: string; raw: string }[]; issued: string[] }

function harness(options: { invoice?: Record<string, unknown>; settings?: Record<string, unknown>; emails?: Record<string, unknown>[]; gmailFails?: boolean; tokens?: boolean } = {}, dbOptions: FakeOptions = {}): Harness {
  const invoice = invoiceRow(options.invoice);
  const items = [{ id: "i1", invoice_id: ID, position: 1, kind: "package", catalog_key: "engagement", name: "Engagement Session", description: "", quantity: 1, unit_cents: 65000 }];
  const schedule = [
    { id: "s1", invoice_id: ID, position: 1, kind: "retainer", label: "Initial retainer", amount_cents: 32500, due_date: "2027-03-12" },
    { id: "s2", invoice_id: ID, position: 2, kind: "balance", label: "Remaining balance", amount_cents: 32500, due_date: "2027-06-12" },
  ];
  const sent: Harness["sent"] = [];
  const issued: string[] = [];
  const fake = fakeSupabase({
    [INVOICES_TABLE]: [invoice], [INVOICE_ITEMS_TABLE]: items, [INVOICE_SCHEDULE_TABLE]: schedule, [LEDGER_TABLE]: [],
    [INVOICE_SETTINGS_TABLE]: [{ ...SETTINGS, ...options.settings }], [INVOICE_EMAILS_TABLE]: options.emails ?? [], [INVOICE_EVENTS_TABLE]: [],
  }, {
    get failWrite() { return dbOptions.failWrite; },
    rpc: { issue_invoice: (args) => { issued.push(String(args.p_id)); invoice.status = "sent"; return { already_issued: false }; } },
  });
  const gmailFetch = (async (_url: unknown, init?: RequestInit) => {
    if (options.gmailFails) return new Response(JSON.stringify({ error: { message: "quota exceeded" } }), { status: 429 });
    const raw = (JSON.parse(String(init?.body)) as { raw: string }).raw;
    sent.push({ raw, to: /^To: (.+)$/m.exec(Buffer.from(raw, "base64url").toString("utf8"))?.[1] ?? "" });
    return new Response(JSON.stringify({ id: `gmail-${sent.length}` }), { status: 200 });
  }) as typeof fetch;
  const tokens = async () => (options.tokens === false ? null : { access_token: "t", refresh_token: "r", expiry_date: 0, email: STUDIO });
  return {
    fake, sent, issued,
    context: { db: fake.client, today: "2027-03-10", origin: "https://www.soloxsnaps.com", gmail: { tokens, fetch: gmailFetch } },
    record: { invoice, items, schedule, payments: [] } as unknown as InvoiceRecord,
  };
}

const input = (over: Partial<SendEmailInput> = {}): SendEmailInput => ({ kind: "invoice", idempotency_key: KEY, subject: "Invoice #2001 from SoloXSnaps", message: "Hi Ana,", confirm_resend: false, ...over });
const failure = async (work: Promise<unknown>) => work.then(() => "resolved", (error: unknown) => (error instanceof InvoiceError ? error.code : String(error)));
const emailRows = (h: Harness) => h.fake.tables[INVOICE_EMAILS_TABLE];

describe("sending", () => {
  beforeEach(() => {
    process.env.CLIENT_LINK_SECRET = "unit-test-secret";
    process.env.INVOICE_EMAILS_LIVE = "true";
    delete process.env.VERCEL_ENV;
  });

  it("sends once and records it", async () => {
    const h = harness();
    expect(await sendInvoiceEmail(h.context, h.record, input())).toEqual({ outcome: "sent", to: "ana@example.com" });
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0].to).toBe("ana@example.com");
    expect(emailRows(h)).toMatchObject([{ kind: "invoice", status: "sent", idempotency_key: KEY, gmail_message_id: "gmail-1" }]);
    expect(h.fake.tables[INVOICE_EVENTS_TABLE]).toMatchObject([{ kind: "email_sent" }]);
  });

  it("checks the actual transport recipient after token refresh before Gmail", async () => {
    const h = harness();
    const before = await previewInvoiceEmail(h.context, h.record, "invoice");
    const tokens = h.context.gmail!.tokens;
    h.context.gmail!.tokens = async () => {
      h.fake.tables[INVOICES_TABLE][0].client_email = "changed@example.com";
      return tokens();
    };
    await expect(sendInvoiceEmail(h.context, h.record, input({ before_delivery: async email => {
      if (email.to !== before.email.to) throw new InvoiceError("reminder_changed", 409, "Recipient changed");
    } }))).rejects.toThrow("Recipient changed");
    expect(h.sent).toHaveLength(0);
  });

  it("does not send the same request twice", async () => {
    const h = harness();
    await sendInvoiceEmail(h.context, h.record, input());
    expect(await sendInvoiceEmail(h.context, h.record, input())).toMatchObject({ outcome: "already_sent" });
    expect(h.sent).toHaveLength(1);
  });

  it("holds an uncertain Gmail delivery so retrying cannot send a duplicate", async () => {
    const dbOptions: FakeOptions = {};
    const h = harness({}, dbOptions);
    const gmail = h.context.gmail!;
    const accepted = gmail.fetch;
    gmail.fetch = (async (...args: Parameters<typeof fetch>) => {
      await accepted(...args);
      throw new TypeError("Connection closed before the response arrived");
    }) as typeof fetch;

    expect(await failure(sendInvoiceEmail(h.context, h.record, input()))).toBe("invoice_email_delivery_unknown");
    expect(emailRows(h)).toMatchObject([{ status: "sending", error: expect.stringContaining("Check Gmail Sent") }]);
    expect(h.fake.tables[INVOICE_EVENTS_TABLE]).toMatchObject([{ kind: "email_delivery_unknown" }]);
    // The production table uniquely constrains idempotency_key; the generic fake does not.
    dbOptions.failWrite = { table: INVOICE_EMAILS_TABLE, kind: "insert", code: "23505" };
    expect(await failure(sendInvoiceEmail(h.context, h.record, input()))).toBe("invoice_email_in_progress");
    expect(h.sent).toHaveLength(1);
  });

  it("allows retrying when Gmail explicitly rejected the first request", async () => {
    const h = harness();
    const gmail = h.context.gmail!;
    const accepted = gmail.fetch;
    gmail.fetch = (async () => new Response(JSON.stringify({ error: { message: "quota exceeded" } }), { status: 429 })) as typeof fetch;

    expect(await failure(sendInvoiceEmail(h.context, h.record, input()))).toBe("invoice_email_failed");
    gmail.fetch = accepted;
    expect(await sendInvoiceEmail(h.context, h.record, input())).toMatchObject({ outcome: "sent" });
    expect(h.sent).toHaveLength(1);
  });

  it("asks before emailing the same kind again, and sends when told to", async () => {
    const h = harness();
    await sendInvoiceEmail(h.context, h.record, input());
    const other = "33333333-3333-4333-8333-333333333333";
    expect(await sendInvoiceEmail(h.context, h.record, input({ idempotency_key: other }))).toMatchObject({ outcome: "confirm_resend" });
    expect(h.sent).toHaveLength(1);
    expect(await sendInvoiceEmail(h.context, h.record, input({ idempotency_key: other, confirm_resend: true }))).toMatchObject({ outcome: "sent" });
    expect(h.sent).toHaveLength(2);
  });

  it("issues a draft before its email goes, and never emails a blocked one", async () => {
    const ready = harness({ invoice: { status: "draft", sent_at: null } });
    await sendInvoiceEmail(ready.context, ready.record, input());
    expect(ready.issued).toEqual([ID]);
    expect(ready.sent).toHaveLength(1);

    const flagged = harness({ invoice: { status: "draft", sent_at: null, review_reasons: ["Confirm the outfits."] } });
    expect(await failure(sendInvoiceEmail(flagged.context, flagged.record, input()))).toBe("invoice_blocked");
    const noMethod = harness({ invoice: { status: "draft", sent_at: null }, settings: { zelle_recipient: "" } });
    expect(await failure(sendInvoiceEmail(noMethod.context, noMethod.record, input()))).toBe("invoice_blocked");
    expect([...flagged.sent, ...noMethod.sent, ...flagged.issued, ...noMethod.issued]).toEqual([]);
  });

  it("keeps reminders off until the setting is turned on", async () => {
    const off = harness();
    expect(await failure(sendInvoiceEmail(off.context, off.record, input({ kind: "reminder" })))).toBe("invoice_blocked");
    expect((await previewInvoiceEmail(off.context, off.record, "reminder")).problems).toEqual(["Payment reminders are turned off in Payment settings."]);
    const on = harness({ settings: { reminders_enabled: true } });
    expect(await sendInvoiceEmail(on.context, on.record, input({ kind: "reminder" }))).toMatchObject({ outcome: "sent" });
  });

  it("sends no reminder for an issued invoice whose schedule is gone, because its page tells the client not to pay yet", async () => {
    const broken = harness({ settings: { reminders_enabled: true } });
    const record = { ...broken.record, schedule: [] };
    expect((await previewInvoiceEmail(broken.context, record, "reminder")).problems).toEqual(["This invoice has no payment schedule that covers its balance. Fix the schedule before sending a reminder."]);
    expect(await failure(sendInvoiceEmail(broken.context, record, input({ kind: "reminder" })))).toBe("invoice_blocked");
    expect(broken.sent).toEqual([]);
  });

  it("will not send a receipt before a payment, or anything for a void invoice", async () => {
    const unpaid = harness();
    expect(await failure(sendInvoiceEmail(unpaid.context, unpaid.record, input({ kind: "receipt" })))).toBe("invoice_blocked");
    const voided = harness({ invoice: { status: "void" } });
    expect(await failure(sendInvoiceEmail(voided.context, voided.record, input()))).toBe("invoice_blocked");
  });

  it("emails only the photographer's own address away from the live site", async () => {
    delete process.env.INVOICE_EMAILS_LIVE;
    const client = harness();
    expect(await failure(sendInvoiceEmail(client.context, client.record, input()))).toBe("invoice_email_not_live");
    expect(client.sent).toEqual([]);
    expect(emailRows(client)).toEqual([]);
    const self = harness({ invoice: { client_email: STUDIO } });
    expect(await sendInvoiceEmail(self.context, self.record, input())).toMatchObject({ outcome: "sent", to: STUDIO });
  });

  it("says so when Gmail is not connected, and records a failed send that can be retried", async () => {
    const none = harness({ tokens: false });
    expect(await failure(sendInvoiceEmail(none.context, none.record, input()))).toBe("invoice_email_no_gmail");
    const failing = harness({ gmailFails: true });
    expect(await failure(sendInvoiceEmail(failing.context, failing.record, input()))).toBe("invoice_email_failed");
    expect(emailRows(failing)).toMatchObject([{ status: "failed", error: "quota exceeded" }]);
    expect(failing.fake.tables[INVOICE_EVENTS_TABLE]).toMatchObject([{ kind: "email_failed" }]);
  });

  it("previews without sending or recording anything", async () => {
    const h = harness();
    const preview = await previewInvoiceEmail(h.context, h.record, "invoice");
    expect(preview.problems).toEqual([]);
    expect(preview.email.to).toBe("ana@example.com");
    expect(preview.email.html).toMatch(/https:\/\/www\.soloxsnaps\.com\/invoice\/[A-Za-z0-9_-]{44}/);
    expect(h.sent).toEqual([]);
    expect(emailRows(h)).toEqual([]);
  });
});
