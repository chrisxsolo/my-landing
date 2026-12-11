// The studio's email about a client's payment report, and the loop that
// delivers it. The email is about a claim: it must read as one, carry nothing
// that opens the client's invoice, never be mistaken for payment evidence by
// the detectors that read the same inbox, and go out once however often
// delivery is attempted. No message is ever sent here.

import { describe, expect, it, vi } from "vitest";
import { isPaymentReceivedSubject, type GmailMessage } from "@/lib/gmailSyncHelpers";
import {
  adminInvoiceUrl, buildPaymentReportNotice, deliverPaymentReportNotice, NOTICE_MAX_ATTEMPTS, NOTICE_RETRY_SECONDS, noticeIdempotencyKey, noticeMailConfig,
  runPaymentReportNoticeWorker, type NoticeDeps, type NoticeSender,
} from "@/lib/invoices/paymentReportNotifications";
import { INVOICES_TABLE, INVOICE_PAYMENT_REPORTS_TABLE } from "@/lib/invoices/constants";
import type { InvoicePaymentReportRow } from "@/lib/invoices/types";
import { findDeterministicPaymentEvidence } from "@/lib/paymentDetection";
import {
  excludePaymentReportNotices, isPaymentReportNotice, PAYMENT_REPORT_NOTICE_HEADER, PAYMENT_REPORT_NOTICE_MARKER, PAYMENT_REPORT_NOTICE_SUBJECT,
} from "@/lib/paymentReportNotice";
import { classifyProviderMessage } from "@/lib/providerDocumentEvents";
import { fakeSupabase } from "../support/fakeSupabase";

const INVOICE = "11111111-1111-4111-8111-111111111111";
const REPORT = "44444444-4444-4444-8444-444444444444";
const invoice = { id: INVOICE, invoice_number: 2001, client_name: "Ana Synthetic" };
const CONFIG = { apiKey: "unit-test-key", from: "Studio <studio@example.com>", to: ["owner@example.com"] };

const report = (over: Partial<InvoicePaymentReportRow> = {}): InvoicePaymentReportRow => ({
  id: REPORT, invoice_id: INVOICE, idempotency_key: "33333333-3333-4333-8333-333333333333", method: "venmo", amount_cents: 25000,
  payer_name: "", reference: "", status: "pending", reported_at: "2027-03-10T20:05:00Z", reviewed_at: null, reviewed_by: null, review_note: null,
  payment_id: null, notification_status: "sending", notification_attempts: 1, notification_next_attempt_at: "2027-03-10T20:05:00Z",
  notification_lease_until: "2027-03-10T20:07:00Z", notification_sent_at: null, notification_provider_id: null, notification_error: null, ...over,
});
const snapshot = () => ({
  ...buildPaymentReportNotice(report(), invoice), version: 1, first_attempt_at: new Date().toISOString(),
  from: CONFIG.from, to: CONFIG.to,
});

describe("the notice", () => {
  const notice = buildPaymentReportNotice(report({ payer_name: "Ana S", reference: "VN-77" }), invoice);

  it("says in its subject and its body that this is an unverified report, with the facts the studio needs", () => {
    expect(notice.subject).toBe("Client reported payment — verification needed · Invoice #2001");
    expect(notice.subject.startsWith(PAYMENT_REPORT_NOTICE_SUBJECT)).toBe(true);
    for (const body of [notice.text, notice.html]) {
      expect(body).toContain("not a receipt");
      expect(body).toContain("#2001");
      expect(body).toContain("Ana Synthetic");
      expect(body).toContain("$250.00");
      expect(body).toContain("Venmo");
      expect(body).toContain("March 10, 2027");
      expect(body).toContain("VN-77");
      expect(body).toContain(PAYMENT_REPORT_NOTICE_MARKER);
    }
    expect(notice.headers[PAYMENT_REPORT_NOTICE_HEADER]).toBe("payment-report");
  });

  it("links to the signed-in admin and carries nothing that opens the client's invoice", () => {
    expect(adminInvoiceUrl(INVOICE)).toBe(`https://www.soloxsnaps.com/admin?tab=invoices&invoice=${INVOICE}`);
    for (const body of [notice.text, notice.html]) {
      expect(body).toContain(`/admin?tab=invoices&amp;invoice=${INVOICE}`.replace("&amp;", body === notice.text ? "&" : "&amp;"));
      expect(body).not.toMatch(/\/invoice\/[A-Za-z0-9_-]{20,}/);
      expect(body).not.toContain("/api/invoice/");
    }
  });

  it("escapes everything a client typed and keeps it out of the subject", () => {
    const hostile = buildPaymentReportNotice(
      report({ payer_name: "<img src=x onerror=alert(1)>", reference: "</td><script>steal()</script>" }),
      { ...invoice, client_name: "Ana <b>Synthetic</b>\r\nBcc: attacker@example.com" },
    );
    expect(hostile.html).not.toContain("<img");
    expect(hostile.html).not.toContain("<script");
    expect(hostile.html).not.toContain("<b>Synthetic");
    expect(hostile.html).toContain("&lt;script&gt;steal()&lt;/script&gt;");
    expect(hostile.subject).toBe("Client reported payment — verification needed · Invoice #2001");
    expect(hostile.text).not.toMatch(/\nBcc:/);
  });

  it("is never payment evidence to the detectors that read the same inbox", () => {
    const gmail: GmailMessage = {
      id: "m1", internalDate: String(Date.parse("2027-03-10T20:05:00Z")), labelIds: ["INBOX"], snippet: notice.text.slice(0, 200),
      payload: { headers: [{ name: "From", value: CONFIG.from }, { name: "To", value: CONFIG.to[0] }, { name: "Subject", value: notice.subject }] },
    };
    expect(classifyProviderMessage(gmail)).toBeNull();
    for (const from of [CONFIG.from, "Venmo <venmo@venmo.com>", "service@paypal.com", "cash@cash.app"]) expect(isPaymentReceivedSubject(notice.subject, from), from).toBe(false);
    expect(findDeterministicPaymentEvidence(notice.text)).toEqual([]);
    expect(findDeterministicPaymentEvidence(notice.subject)).toEqual([]);
    expect(isPaymentReportNotice({ subject: notice.subject })).toBe(true);
    expect(isPaymentReportNotice({ subject: "Fwd: something else", text: notice.text })).toBe(true);
    // check-payment only keeps the first 1,500 characters of a body: the marker must be inside them.
    expect(isPaymentReportNotice({ text: notice.text.slice(0, 1500) })).toBe(true);
    expect(isPaymentReportNotice({ subject: "Deposit sent!", text: "Hi! I just sent the deposit via Venmo." })).toBe(false);
  });

  it("is excluded from searches that are not limited to a payment provider", () => {
    expect(excludePaymentReportNotices('"Ana Synthetic" (paid OR venmo)')).toBe(
      '"Ana Synthetic" (paid OR venmo) -subject:"client reported payment" -"soloxsnaps-unverified-payment-report" -"this is not a real booking and no money is owed"',
    );
  });
});

describe("mail settings", () => {
  it("come from the server alone, and are missing unless all three are set", () => {
    const saved = { ...process.env };
    try {
      process.env.RESEND_API_KEY = "k";
      process.env.CONTACT_EMAIL_FROM = "Studio <studio@example.com>";
      process.env.CONTACT_EMAIL_TO = " owner@example.com , not-an-address,, second@example.com ";
      expect(noticeMailConfig()).toEqual({ apiKey: "k", from: "Studio <studio@example.com>", to: ["owner@example.com", "second@example.com"] });
      process.env.CONTACT_EMAIL_TO = "";
      expect(noticeMailConfig()).toBeNull();
      process.env.CONTACT_EMAIL_TO = "owner@example.com";
      delete process.env.RESEND_API_KEY;
      expect(noticeMailConfig()).toBeNull();
    } finally {
      process.env = saved;
    }
  });
});

/** A database whose claim hands out the given reports once, and records how each attempt was settled. */
function database(claimable: InvoicePaymentReportRow[]) {
  const queue = [...claimable];
  const claims: Record<string, unknown>[] = [];
  const settled: Record<string, unknown>[] = [];
  const fake = fakeSupabase({
    [INVOICES_TABLE]: [{ ...invoice }],
    [INVOICE_PAYMENT_REPORTS_TABLE]: claimable.map((row) => ({ ...row })),
  }, {
    rpc: {
      claim_invoice_payment_report_notifications: (args) => {
        claims.push(args);
        if (args.p_report_id) {
          const index = queue.findIndex((entry) => entry.id === args.p_report_id);
          return index < 0 ? [] : queue.splice(index, 1);
        }
        return queue.splice(0, args.p_limit as number);
      },
      complete_invoice_payment_report_notification: (args) => { settled.push(args); return { settled: true }; },
    },
  });
  return { db: fake.client, claims, settled, ops: fake.ops, tables: fake.tables };
}

const deps = (send: NoticeSender, over: Partial<NoticeDeps> = {}): NoticeDeps => ({ send, config: () => CONFIG, live: () => true, ...over });
const delivered: NoticeSender = async () => ({ ok: true, providerId: "re_123" });

describe("delivering the notice", () => {
  it("sends once with the report's own idempotency key and records the provider's id", async () => {
    const send = vi.fn(delivered);
    const { db, claims, settled, ops } = database([report()]);
    expect(await deliverPaymentReportNotice(db, REPORT, {}, deps(send))).toBe("sent");
    expect(send).toHaveBeenCalledTimes(1);
    const [email, key, config] = send.mock.calls[0];
    expect(key).toBe(noticeIdempotencyKey(REPORT, email.text));
    expect(key).toMatch(new RegExp(`^invoice-payment-report/${REPORT}/[0-9a-f]{12}$`));
    expect(noticeIdempotencyKey(REPORT, `${email.text} edited`)).not.toBe(key);
    expect(config.to).toEqual(["owner@example.com"]);
    expect(email.subject).toContain("Invoice #2001");
    expect(claims[0]).toMatchObject({ p_report_id: REPORT, p_force: false, p_max_attempts: NOTICE_MAX_ATTEMPTS });
    expect(settled).toEqual([expect.objectContaining({ p_report_id: REPORT, p_attempt: 1, p_ok: true, p_provider_id: "re_123", p_error: null })]);
    // Only the immutable notice payload is persisted; no payment, invoice or booking changes.
    expect(ops).toHaveLength(2);
    expect(ops[0]).toMatchObject({ table: INVOICE_PAYMENT_REPORTS_TABLE, kind: "update" });
    expect(JSON.stringify(ops[0].payload)).not.toContain(CONFIG.apiKey);
  });

  it("sends nothing when another worker already holds the report", async () => {
    const send = vi.fn(delivered);
    const { db, settled } = database([]);
    expect(await deliverPaymentReportNotice(db, REPORT, {}, deps(send))).toBe("not_claimed");
    expect(send).not.toHaveBeenCalled();
    expect(settled).toEqual([]);
  });

  it("uses the same key on every attempt, so a timeout after the provider accepted cannot send twice", async () => {
    const keys: string[] = [];
    const send = vi.fn<NoticeSender>(async (_email, key) => { keys.push(key); return keys.length === 1 ? { ok: false, error: "The email provider did not answer in time." } : { ok: true, providerId: "re_123" }; });
    const first = database([report({ notification_attempts: 1 })]);
    expect(await deliverPaymentReportNotice(first.db, REPORT, {}, deps(send))).toBe("failed");
    const second = database([report({ notification_attempts: 2,
      notification_snapshot: first.tables[INVOICE_PAYMENT_REPORTS_TABLE][0].notification_snapshot })]);
    second.tables[INVOICES_TABLE][0].client_name = "Edited after provider accepted";
    expect(await deliverPaymentReportNotice(second.db, REPORT, {}, deps(send, {
      config: () => ({ apiKey: "rotated-key", from: "new@example.com", to: ["changed@example.com"] }),
    }))).toBe("sent");
    expect(new Set(keys).size).toBe(1);
    expect(send.mock.calls[1][0]).toEqual(send.mock.calls[0][0]);
    expect(send.mock.calls[1][2]).toEqual({ ...CONFIG, apiKey: "rotated-key" });
    expect(first.settled[0]).toMatchObject({ p_ok: false, p_attempt: 1, p_error: "The email provider did not answer in time.", p_retry_seconds: NOTICE_RETRY_SECONDS[0] });
  });

  it("backs off further after each failed attempt, inside the provider's 24 hours", async () => {
    const failing: NoticeSender = async () => ({ ok: false, error: "rate_limit_exceeded: slow down" });
    const waits: unknown[] = [];
    for (let attempt = 1; attempt <= NOTICE_MAX_ATTEMPTS; attempt += 1) {
      const { db, settled } = database([report({ notification_attempts: attempt, notification_snapshot: snapshot() })]);
      await deliverPaymentReportNotice(db, REPORT, {}, deps(failing));
      waits.push(settled[0].p_retry_seconds);
    }
    expect(waits).toEqual([120, 600, 1800, 7200, 21600, 21600]);
    expect(NOTICE_RETRY_SECONDS.reduce((total, seconds) => total + seconds, 0)).toBeLessThan(24 * 3600);
  });

  it("keeps the report and records why when email is not set up, when this is not the live site, or when the sender throws", async () => {
    const send = vi.fn(delivered);
    const missing = database([report()]);
    expect(await deliverPaymentReportNotice(missing.db, REPORT, {}, deps(send, { config: () => null }))).toBe("failed");
    expect(String(missing.settled[0].p_error)).toContain("Email is not set up");
    const offline = database([report()]);
    expect(await deliverPaymentReportNotice(offline.db, REPORT, {}, deps(send, { live: () => false }))).toBe("failed");
    expect(String(offline.settled[0].p_error)).toContain("not the live site");
    expect(send).not.toHaveBeenCalled();
    const broken = database([report()]);
    expect(await deliverPaymentReportNotice(broken.db, REPORT, {}, deps(async () => { throw new Error("socket hang up"); }))).toBe("failed");
    expect(broken.settled[0]).toMatchObject({ p_ok: false, p_error: "socket hang up" });
  });

  it("lets the photographer force a retry past the back-off", async () => {
    const { db, claims } = database([report({ notification_attempts: 7, notification_snapshot: snapshot() })]);
    expect(await deliverPaymentReportNotice(db, REPORT, { force: true }, deps(delivered))).toBe("sent");
    expect(claims[0]).toMatchObject({ p_report_id: REPORT, p_force: true });
  });

  it.each(["config", "offline", "invoice"])("can retry a known pre-send %s failure after setup is corrected", async (failure) => {
    const send = vi.fn(delivered);
    const first = database([report()]);
    if (failure === "invoice") first.tables[INVOICES_TABLE] = [];
    const overrides = failure === "config" ? { config: () => null } : failure === "offline" ? { live: () => false } : {};
    expect(await deliverPaymentReportNotice(first.db, REPORT, {}, deps(send, overrides))).toBe("failed");
    const saved = first.tables[INVOICE_PAYMENT_REPORTS_TABLE][0].notification_snapshot;
    expect(saved).toEqual({ version: 1, state: "not_started" });
    expect(send).not.toHaveBeenCalled();
    const second = database([report({ notification_attempts: 2, notification_snapshot: saved })]);
    expect(await deliverPaymentReportNotice(second.db, REPORT, {}, deps(send))).toBe("sent");
  });

  it("persists all provider fields before making the first external call", async () => {
    const current = database([report()]);
    const send = vi.fn<NoticeSender>(async (email, _key, config) => {
      const saved = current.tables[INVOICE_PAYMENT_REPORTS_TABLE][0].notification_snapshot;
      expect(saved).toMatchObject({ ...email, from: config.from, to: config.to });
      expect(JSON.stringify(saved)).not.toContain(config.apiKey);
      return { ok: true, providerId: "accepted" };
    });
    expect(await deliverPaymentReportNotice(current.db, REPORT, {}, deps(send))).toBe("sent");
  });

  it.each([false, true])("holds a snapshot-free legacy retry, including force=%s", async (force) => {
    const send = vi.fn(delivered);
    const current = database([report({ notification_attempts: 2 })]);
    expect(await deliverPaymentReportNotice(current.db, REPORT, { force }, deps(send))).toBe("failed");
    expect(send).not.toHaveBeenCalled();
    expect(current.settled[0]).toMatchObject({ p_max_attempts: 2, p_error: expect.stringContaining("no saved payload") });
  });

  it.each([false, true])("holds retries after the provider deduplication window, including force=%s", async (force) => {
    const send = vi.fn(delivered);
    const current = database([report({ notification_attempts: 2, notification_snapshot: {
      ...snapshot(), first_attempt_at: new Date(Date.now() - 24 * 3600_000).toISOString(),
    } })]);
    expect(await deliverPaymentReportNotice(current.db, REPORT, { force }, deps(send))).toBe("failed");
    expect(send).not.toHaveBeenCalled();
    expect(current.settled[0]).toMatchObject({ p_max_attempts: 2, p_error: expect.stringContaining("24-hour") });
  });

  it.each(["newer_claim", "expired_lease", "already_sent"])("does not send a frozen snapshot after %s", async (change) => {
    const send = vi.fn(delivered);
    const current = database([report({ notification_snapshot: snapshot() })]);
    const stored = current.tables[INVOICE_PAYMENT_REPORTS_TABLE][0];
    if (change === "newer_claim") stored.notification_attempts = 2;
    if (change === "expired_lease") stored.notification_lease_until = new Date(0).toISOString();
    if (change === "already_sent") stored.notification_status = "sent";
    expect(await deliverPaymentReportNotice(current.db, REPORT, {}, deps(send))).toBe("failed");
    expect(send).not.toHaveBeenCalled();
  });
});

describe("the retry worker", () => {
  it("drains what is due and reports what happened; two workers never send the same notice", async () => {
    const other = "55555555-5555-4555-8555-555555555555";
    const send = vi.fn<NoticeSender>(async (email) => (email.text.includes(other) ? { ok: false, error: "bounced" } : { ok: true, providerId: "re_1" }));
    const { db, settled } = database([report(), report({ id: other })]);
    const [first, second] = await Promise.all([runPaymentReportNoticeWorker(db, deps(send)), runPaymentReportNoticeWorker(db, deps(send))]);
    expect(first).toEqual({ claimed: 2, sent: 1, failed: 1 });
    expect(second).toEqual({ claimed: 0, sent: 0, failed: 0 });
    expect(send).toHaveBeenCalledTimes(2);
    expect(settled.map((entry) => entry.p_ok).sort()).toEqual([false, true]);
  });
});
