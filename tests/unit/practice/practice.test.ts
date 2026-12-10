// Practice documents: the practice client, the one inbox they can reach, and
// how they are kept apart from real invoices and contracts. Synthetic
// addresses only.

import { beforeEach, describe, expect, it } from "vitest";
import type { ContractSummary } from "@/lib/contracts/adminView";
import { contractMetrics, summarizeContract } from "@/lib/contracts/adminView";
import { buildContractDocument } from "@/lib/contracts/document";
import { buildCodeEmail, buildContractEmail, contractEmailDraft } from "@/lib/contracts/email";
import { contractErrorFrom } from "@/lib/contracts/errors";
import { renderContractPdf } from "@/lib/contracts/pdf";
import { invoiceMetrics, summarizeInvoice } from "@/lib/invoices/adminView";
import { INVOICES_TABLE, INVOICE_EMAILS_TABLE, INVOICE_EVENTS_TABLE, INVOICE_ITEMS_TABLE, INVOICE_SCHEDULE_TABLE, INVOICE_SETTINGS_TABLE, LEDGER_TABLE } from "@/lib/invoices/constants";
import { buildInvoiceDocument } from "@/lib/invoices/document";
import { buildInvoiceEmail, invoiceEmailDraft } from "@/lib/invoices/email";
import { deliverThroughGmail, gmailTokensFor, sendInvoiceEmail, type EmailContext, type SendEmailInput } from "@/lib/invoices/emailSend";
import { InvoiceError, invoiceErrorFrom } from "@/lib/invoices/errors";
import { computeInvoiceTotals } from "@/lib/invoices/money";
import { renderInvoicePdf } from "@/lib/invoices/pdf";
import { invoiceSettingsSchema, type InvoiceRecord, type InvoiceRow } from "@/lib/invoices/types";
import { excludePaymentReportNotices, isPaymentReportNotice } from "@/lib/paymentReportNotice";
import { checkInvoice } from "@/lib/invoices/validate";
import { filterCounts, visibleInvoices } from "@/app/admin/invoices/editorState";
import { resetSummary } from "@/app/admin/practice/PracticeDialog";
import { contractFilterCounts, visibleContracts } from "@/app/admin/contracts/dashboardState";
import {
  PRACTICE_CLIENT_NAME, PRACTICE_MAIL_PHRASE, PRACTICE_NOTICE, PRACTICE_SUBJECT_TAG, isPracticeInbox, practicePaymentInstructions, practiceSubject,
} from "@/lib/practice/constants";
import { lockPracticeContractFields, lockPracticeInvoiceFields, practiceContractVariables, practiceInvoiceContent } from "@/lib/practice/documents";
import { assertPracticeRecipient, requirePracticeInbox, resolvePracticeInbox } from "@/lib/practice/inbox";
import { SETTINGS as CONTRACT_SETTINGS, TODAY as CONTRACT_TODAY, contractRow } from "../contracts/fixtures";
import { fakeSupabase, type FakeSupabase } from "../support/fakeSupabase";

const TODAY = "2026-12-09";
const BRANDING = { name: "SoloXSnaps", contactEmail: "studio@example.com" };
const OWNER = "owner@example.com";
const STRANGER = "someone-else@example.com";
const ID = "11111111-1111-4111-8111-111111111111";
const KEY = "22222222-2222-4222-8222-222222222222";
const tokens = (email: string | null = OWNER) => async () => (email === null ? null : { access_token: "t", refresh_token: "r", expiry_date: 0, email });
const codeOf = async (work: Promise<unknown>) => work.then(() => "resolved", (error: unknown) => (error instanceof InvoiceError ? error.code : String(error)));

describe("the practice inbox", () => {
  it("is the connected Gmail address, lowercased, and nothing when Gmail is not connected", async () => {
    expect(await resolvePracticeInbox(tokens("Owner@Example.com"))).toBe(OWNER);
    expect(await resolvePracticeInbox(tokens(null))).toBeNull();
    // A connection that never learned its address has no inbox to send to.
    expect(await resolvePracticeInbox(tokens("Gmail"))).toBeNull();
    expect(await codeOf(requirePracticeInbox(tokens(null)))).toBe("practice_no_inbox");
  });

  it("matches the exact address only: no plus tag, no alias, no look-alike", () => {
    expect(isPracticeInbox(" Owner@Example.com ", OWNER)).toBe(true);
    for (const other of ["owner+test@example.com", "owner@example.co", "o.wner@example.com", "owner@example.com.evil.test", "", STRANGER]) {
      expect(isPracticeInbox(other, OWNER)).toBe(false);
    }
    expect(isPracticeInbox(OWNER, null)).toBe(false);
  });

  it("refuses any other recipient before anything is issued", async () => {
    expect(await assertPracticeRecipient(OWNER, tokens())).toBe(OWNER);
    expect(await codeOf(assertPracticeRecipient(STRANGER, tokens()))).toBe("practice_recipient_mismatch");
    expect(await codeOf(assertPracticeRecipient("owner+1@example.com", tokens()))).toBe("practice_recipient_mismatch");
    expect(await codeOf(assertPracticeRecipient(OWNER, tokens(null)))).toBe("practice_no_inbox");
  });
});

describe("the practice invoice", () => {
  const content = practiceInvoiceContent(TODAY, OWNER);

  it("is $100.00 paid as $50.00 + $50.00, each with its own deadline", () => {
    expect(computeInvoiceTotals(content.items, content.fields.tax_rate_bps).totalCents).toBe(10_000);
    expect(content.schedule.map((row) => [row.kind, row.amount_cents, row.due_date])).toEqual([
      ["retainer", 5_000, "2026-12-12"], ["balance", 5_000, "2026-12-23"],
    ]);
    expect(content.fields.due_date).toBe("2026-12-23");
  });

  it("is addressed to the practice client at the practice inbox, with no booking", () => {
    expect(content.fields).toMatchObject({ client_name: PRACTICE_CLIENT_NAME, client_email: OWNER, inquiry_id: null, client_session_id: null });
  });

  it("is ready to send as it stands", () => {
    expect(checkInvoice({ fields: content.fields, items: content.items, schedule: content.schedule }, TODAY).blockers).toEqual([]);
  });

  it("keeps its client and stays off every booking whatever a save asks for", () => {
    const tampered = { ...content.fields, client_name: "Real Client", client_email: STRANGER, inquiry_id: 501, client_session_id: "33333333-3333-4333-8333-333333333333" };
    expect(lockPracticeInvoiceFields(tampered, { client_email: OWNER }, OWNER)).toMatchObject({
      client_name: PRACTICE_CLIENT_NAME, client_email: OWNER, inquiry_id: null, client_session_id: null,
    });
    // With Gmail disconnected the stored address is kept: a typed one never gets in.
    expect(lockPracticeInvoiceFields(tampered, { client_email: OWNER }, null).client_email).toBe(OWNER);
  });

  it("shows placeholder payment details: no real handle, link or QR code", () => {
    const instructions = practicePaymentInstructions(900001);
    expect(instructions.methods.map((method) => [method.handle, method.link, method.qrUrl])).toEqual([["practice@example.com", null, null], ["practice only (no Venmo account)", null, null]]);
    expect(instructions.note).toContain("Do not send money");
  });
});

describe("the practice contract", () => {
  it("fills every booking field with synthetic values that match the practice invoice", () => {
    const variables = practiceContractVariables(TODAY);
    expect(variables).toMatchObject({ TOTAL_FEE: "$100.00", RETAINER: "$50.00", REMAINING: "$50.00", RETAINER_DUE_DATE: "December 12, 2026", FINAL_DATE: "December 23, 2026" });
    expect(Object.values(variables).every((value) => value.trim().length > 0)).toBe(true);
  });

  it("keeps its client and stays off every booking whatever a save asks for", () => {
    const { contract } = { contract: contractRow({ client_email: OWNER }) };
    const locked = lockPracticeContractFields({ ...contract, client_name: "Real Client", client_email: STRANGER, inquiry_id: 501 }, contract, OWNER);
    expect(locked).toMatchObject({ client_name: PRACTICE_CLIENT_NAME, client_email: OWNER, inquiry_id: null });
  });
});

// ── what a practice document looks like ──────────────────────────────────────

const INVOICE_SETTINGS = invoiceSettingsSchema.parse({
  business_name: "SoloXSnaps", contact_email: "studio@example.com", contact_phone: "", banner_image_url: "", accepted_methods: ["zelle", "venmo"],
  recipient_name: "Synthetic Studio Owner", zelle_recipient: "real-pay@example.com", zelle_qr_url: "https://cdn.example.com/zelle-qr.png", venmo_username: "@real-studio",
  venmo_link: "", venmo_qr_url: "", payment_instructions: "", reference_instructions: "", default_tax_rate_bps: 0, retainer_due_days: 2, reminders_enabled: false,
});

function invoiceRow(over: Partial<InvoiceRow> = {}): InvoiceRow {
  return {
    id: ID, invoice_number: 900001, is_practice: true, status: "sent", currency: "USD", inquiry_id: null, client_session_id: null, client_name: PRACTICE_CLIENT_NAME,
    client_email: OWNER, client_phone: "", service_key: "", service_label: "Practice session", session_date: "2027-01-08", session_time: "", location: "", city: "",
    county: "", issue_date: TODAY, due_date: "2026-12-23", notes: "", internal_notes: "", tax_rate_bps: 0, subtotal_cents: 10_000, discount_cents: 0, tax_cents: 0,
    total_cents: 10_000, review_reasons: [], pricing_snapshot: null, link_version: 1, link_expires_at: null, sent_at: "2026-12-09T19:00:00Z", first_viewed_at: null,
    last_viewed_at: null, view_count: 0, voided_at: null, void_reason: null, revision: 2, created_at: "2026-12-09T18:00:00Z", updated_at: "2026-12-09T19:00:00Z", ...over,
  };
}

function invoiceRecord(over: Partial<InvoiceRow> = {}, payments: InvoiceRecord["payments"] = []): InvoiceRecord {
  const invoice = invoiceRow(over);
  return {
    invoice, payments,
    items: [{ id: "i1", invoice_id: invoice.id, position: 1, kind: "custom", catalog_key: "", name: "Practice session (not a real booking)", description: "", quantity: 1, unit_cents: 10_000 }],
    schedule: [
      { id: "s1", invoice_id: invoice.id, position: 1, kind: "retainer", label: "Initial retainer", amount_cents: 5_000, due_date: "2026-12-12" },
      { id: "s2", invoice_id: invoice.id, position: 2, kind: "balance", label: "Remaining balance", amount_cents: 5_000, due_date: "2026-12-23" },
    ],
  };
}

const pdfText = (bytes: Uint8Array) => Buffer.from(bytes).toString("latin1");

describe("how a practice invoice reads", () => {
  const practice = buildInvoiceDocument(invoiceRecord(), INVOICE_SETTINGS, TODAY);
  const real = buildInvoiceDocument(invoiceRecord({ is_practice: false, invoice_number: 2001 }), INVOICE_SETTINGS, TODAY);

  it("never carries the studio's real payment details", () => {
    expect(practice.practice).toBe(true);
    expect(JSON.stringify(practice.instructions)).not.toMatch(/real-pay|real-studio|zelle-qr|venmo\.com/);
    expect(real.practice).toBe(false);
    expect(JSON.stringify(real.instructions)).toContain("real-pay@example.com");
  });

  it("tags the subject of every email, even when the tag was edited out", () => {
    for (const kind of ["invoice", "reminder", "receipt"] as const) expect(invoiceEmailDraft(practice, kind).subject.startsWith(`${PRACTICE_SUBJECT_TAG} `)).toBe(true);
    const edited = buildInvoiceEmail(practice, { kind: "invoice", subject: "Your invoice", message: "Hi," }, OWNER, "https://example.com/invoice/tok");
    expect(edited.subject).toBe(`${PRACTICE_SUBJECT_TAG} Your invoice`);
    expect(edited.html).toContain(PRACTICE_NOTICE);
    expect(edited.text.startsWith(PRACTICE_NOTICE)).toBe(true);
    expect(practiceSubject(`${PRACTICE_SUBJECT_TAG} Your invoice`)).toBe(`${PRACTICE_SUBJECT_TAG} Your invoice`);
  });

  it("leaves a real invoice's email exactly as it was", () => {
    const email = buildInvoiceEmail(real, invoiceEmailDraft(real, "invoice"), "ana@example.com", "https://example.com/invoice/tok");
    expect(email.subject).toBe("Invoice #2001 from SoloXSnaps");
    expect(`${email.html}${email.text}`).not.toContain(PRACTICE_NOTICE);
  });

  it("renders a PDF for both kinds", async () => {
    expect(pdfText(await renderInvoicePdf(practice)).startsWith("%PDF")).toBe(true);
    expect(pdfText(await renderInvoicePdf(real)).startsWith("%PDF")).toBe(true);
  });
});

describe("how a practice contract reads", () => {
  const record = (practice: boolean) => ({ contract: contractRow({ is_practice: practice, client_email: OWNER }), signatures: [] });
  const practice = buildContractDocument(record(true), CONTRACT_SETTINGS, BRANDING, CONTRACT_TODAY);
  const real = buildContractDocument(record(false), CONTRACT_SETTINGS, BRANDING, CONTRACT_TODAY);

  it("marks the document without touching the agreement's own words", () => {
    expect(practice.practice).toBe(true);
    expect(practice.text).toBe(real.text);
    expect(practice.text).not.toContain("Practice document");
  });

  it("tags every email, the sign-in code included", () => {
    for (const kind of ["contract", "reminder", "signed", "completed"] as const) {
      const email = buildContractEmail(practice, { ...contractEmailDraft(practice, kind), subject: "Edited subject" }, OWNER, "https://example.com/contract/tok");
      expect(email.subject).toBe(`${PRACTICE_SUBJECT_TAG} Edited subject`);
      expect(email.html).toContain(PRACTICE_NOTICE);
    }
    const code = buildCodeEmail("SoloXSnaps", "246810", OWNER, true);
    expect(code.subject.startsWith(PRACTICE_SUBJECT_TAG)).toBe(true);
    expect(code.text).toContain(PRACTICE_NOTICE);
    expect(buildCodeEmail("SoloXSnaps", "246810", "ana@example.com").subject).toBe("246810 is your code to sign with SoloXSnaps");
    expect(buildContractEmail(real, contractEmailDraft(real, "contract"), "ana@example.com", "https://example.com/contract/tok").html).not.toContain(PRACTICE_NOTICE);
  });

  it("renders a PDF for both kinds", async () => {
    expect(pdfText(await renderContractPdf(practice, [])).startsWith("%PDF")).toBe(true);
    expect(pdfText(await renderContractPdf(real, [])).startsWith("%PDF")).toBe(true);
  });
});

// ── kept out of the numbers ──────────────────────────────────────────────────

describe("totals, filters and counts", () => {
  const paid = [{ id: 1, invoice_id: ID, inquiry_id: null, amount_cents: 5_000, method: "Zelle", payment_type: "deposit_1", note: "", status: "active", paid_at: "2026-12-09T12:00:00.000Z", source: "practice" }];
  const REAL_ID = "44444444-4444-4444-8444-444444444444";
  const records = [
    invoiceRecord({}, paid),
    invoiceRecord({ id: REAL_ID, is_practice: false, invoice_number: 2001, client_name: "Ana Synthetic", client_email: "ana@example.com" }),
  ];
  const summaries = records.map((record) => summarizeInvoice(record, TODAY));

  it("counts only real invoices and real payments", () => {
    const metrics = invoiceMetrics(records, summaries, TODAY);
    expect(metrics).toMatchObject({ outstandingCents: 10_000, receivedThisMonthCents: 0, awaitingPayment: 1, drafts: 0 });
  });

  it("lists practice invoices under Practice and nowhere else", () => {
    const counts = filterCounts(summaries);
    expect(counts.practice).toBe(1);
    expect(counts.all).toBe(1);
    expect(visibleInvoices(summaries, "all", "", "newest").map((row) => row.number)).toEqual([2001]);
    expect(visibleInvoices(summaries, "practice", "", "newest").map((row) => row.number)).toEqual([900001]);
    for (const filter of ["sent", "unpaid", "partially_paid", "reported"] as const) {
      expect(visibleInvoices(summaries, filter, "", "newest").every((row) => !row.practice)).toBe(true);
    }
  });

  it("does the same for contracts", () => {
    const rows: ContractSummary[] = [
      summarizeContract({ contract: contractRow({ is_practice: true, contract_number: 900001 }), signatures: [] }, CONTRACT_TODAY),
      summarizeContract({ contract: contractRow({ id: REAL_ID }), signatures: [] }, CONTRACT_TODAY),
    ];
    expect(contractMetrics(rows).drafts).toBe(1);
    expect(contractFilterCounts(rows)).toMatchObject({ all: 1, draft: 1, practice: 1 });
    expect(visibleContracts(rows, "all", "").map((row) => row.contract_number)).toEqual([3001]);
    expect(visibleContracts(rows, "practice", "").map((row) => row.contract_number)).toEqual([900001]);
  });
});

// ── the recipient lock, on the live site ─────────────────────────────────────

interface Harness { fake: FakeSupabase; context: EmailContext; record: InvoiceRecord; sent: string[]; issued: string[] }

function harness(over: Partial<InvoiceRow> = {}, gmailAddress: string | null = OWNER): Harness {
  const record = invoiceRecord(over);
  const sent: string[] = [];
  const issued: string[] = [];
  const fake = fakeSupabase({
    [INVOICES_TABLE]: [record.invoice as unknown as Record<string, unknown>], [INVOICE_ITEMS_TABLE]: record.items as unknown as Record<string, unknown>[],
    [INVOICE_SCHEDULE_TABLE]: record.schedule as unknown as Record<string, unknown>[], [LEDGER_TABLE]: [],
    [INVOICE_SETTINGS_TABLE]: [{ id: 1, ...INVOICE_SETTINGS }], [INVOICE_EMAILS_TABLE]: [], [INVOICE_EVENTS_TABLE]: [],
  }, { rpc: { issue_invoice: (args) => { issued.push(String(args.p_id)); return { already_issued: false }; } } });
  const gmailFetch = (async (_url: unknown, init?: RequestInit) => {
    const raw = Buffer.from((JSON.parse(String(init?.body)) as { raw: string }).raw, "base64url").toString("utf8");
    sent.push(/^To: (.+)$/m.exec(raw)?.[1] ?? "");
    return new Response(JSON.stringify({ id: "gmail-1" }), { status: 200 });
  }) as typeof fetch;
  return { fake, sent, issued, record, context: { db: fake.client, today: TODAY, origin: "https://www.soloxsnaps.com", gmail: { tokens: tokens(gmailAddress), fetch: gmailFetch } } };
}

const input = (over: Partial<SendEmailInput> = {}): SendEmailInput => ({ kind: "invoice", idempotency_key: KEY, subject: "Invoice", message: "Hi,", confirm_resend: false, ...over });

describe("sending a practice invoice from the live site", () => {
  beforeEach(() => {
    process.env.CLIENT_LINK_SECRET = "unit-test-secret";
    process.env.VERCEL_ENV = "production";
    delete process.env.INVOICE_EMAILS_LIVE;
  });

  it("goes to the connected Gmail address", async () => {
    const h = harness();
    expect(await sendInvoiceEmail(h.context, h.record, input())).toEqual({ outcome: "sent", to: OWNER });
    expect(h.sent).toEqual([OWNER]);
  });

  it.each([STRANGER, "owner+practice@example.com", "practice@example.com"])("is refused for %s before anything is claimed, issued or sent", async (address) => {
    const h = harness({ client_email: address, status: "draft", sent_at: null });
    expect(await codeOf(sendInvoiceEmail(h.context, h.record, input()))).toBe("practice_recipient_mismatch");
    expect(h.sent).toEqual([]);
    expect(h.issued).toEqual([]);
    expect(h.fake.tables[INVOICE_EMAILS_TABLE]).toEqual([]);
    expect(h.fake.tables[INVOICE_EVENTS_TABLE]).toEqual([]);
  });

  it("is refused when the connected Gmail account is not the address on the invoice", async () => {
    const h = harness({}, "new-owner@example.com");
    expect(await codeOf(sendInvoiceEmail(h.context, h.record, input()))).toBe("practice_recipient_mismatch");
    expect(h.sent).toEqual([]);
  });

  it("still sends a real invoice to its real client", async () => {
    const h = harness({ is_practice: false, invoice_number: 2001, client_email: "ana@example.com" });
    expect(await sendInvoiceEmail(h.context, h.record, input())).toEqual({ outcome: "sent", to: "ana@example.com" });
  });

  it("does not wait for real payment details: it shows placeholders", async () => {
    const h = harness({ status: "draft", sent_at: null });
    h.fake.tables[INVOICE_SETTINGS_TABLE][0] = { ...h.fake.tables[INVOICE_SETTINGS_TABLE][0], zelle_recipient: "", venmo_username: "" };
    expect(await sendInvoiceEmail(h.context, h.record, input())).toMatchObject({ outcome: "sent" });
    expect(h.issued).toEqual([ID]);
  });

  it("is stopped at the last step too, where every document email leaves from", async () => {
    const gmail = { tokens: tokens(), fetch: (async () => { throw new Error("Gmail must not be called"); }) as typeof fetch };
    const email = { to: STRANGER, subject: "s", html: "<p>x</p>", text: "x" };
    const live = { access_token: "t", refresh_token: "r", expiry_date: 0, email: OWNER };
    expect(await codeOf(deliverThroughGmail({ gmail }, live, email, "SoloXSnaps", true))).toBe("practice_recipient_mismatch");
    expect(await codeOf(gmailTokensFor({ gmail }, STRANGER, true))).toBe("practice_recipient_mismatch");
    expect((await gmailTokensFor({ gmail }, STRANGER)).email).toBe(OWNER);
  });
});

describe("practice mail and the payment detectors", () => {
  const practice = buildInvoiceDocument(invoiceRecord({}, [{ id: 1, invoice_id: ID, inquiry_id: null, amount_cents: 5_000, method: "Zelle", payment_type: "deposit_1", note: "", status: "active", paid_at: "2026-12-09T12:00:00.000Z", source: "practice" }]), INVOICE_SETTINGS, TODAY);

  it("is never read as payment evidence: every practice email is recognised by subject or by body alone", () => {
    for (const kind of ["invoice", "reminder", "receipt"] as const) {
      const email = buildInvoiceEmail(practice, invoiceEmailDraft(practice, kind), OWNER, "https://example.com/invoice/tok");
      expect(isPaymentReportNotice({ subject: email.subject })).toBe(true);
      expect(isPaymentReportNotice({ subject: "Fwd: receipt", text: email.text.slice(0, 1500) })).toBe(true);
      expect(isPaymentReportNotice({ subject: "Fwd: receipt", text: email.html })).toBe(true);
    }
    const code = buildCodeEmail("SoloXSnaps", "246810", OWNER, true);
    expect(isPaymentReportNotice({ subject: "Fwd", text: code.text })).toBe(true);
    expect(excludePaymentReportNotices("from:(owner@example.com)")).toContain(`-"${PRACTICE_MAIL_PHRASE.toLowerCase()}"`);
  });

  it("leaves a real client's email alone, even one that mentions practice", () => {
    expect(isPaymentReportNotice({ subject: "Deposit sent after band practice", text: "Hi! I just sent the $200 deposit via Venmo." })).toBe(false);
  });
});

describe("clearing practice documents", () => {
  const row = (status: string) => ({ id: status, number: 900001, status, createdAt: "2026-12-09T18:00:00Z", email: OWNER });
  const overview = (invoices: string[], contracts: string[]) => ({ clientName: PRACTICE_CLIENT_NAME, inbox: OWNER, invoices: invoices.map(row), contracts: contracts.map(row) });

  it("says how many drafts go and how many issued documents are voided and kept, across both kinds", () => {
    expect(resetSummary(overview(["draft", "sent", "void"], ["draft", "signed"]))).toBe("This will delete 2 practice drafts and void 2 practice documents already sent or signed (kept with their history).");
    expect(resetSummary(overview(["draft"], []))).toBe("This will delete 1 practice draft.");
    expect(resetSummary(overview(["void"], ["void"]))).toBe("Every practice document is already void. Nothing will change.");
  });
});

describe("what the database refuses, in words", () => {
  it.each(["practice_flag_locked", "practice_no_booking_link", "practice_cross_link", "practice_invoice_no_ledger", "practice_payment_real_invoice"])("%s reads as a sentence on both screens", (code) => {
    expect(invoiceErrorFrom({ message: code })?.code).toBe(code);
    expect(contractErrorFrom({ message: `ERROR: ${code}` })?.code).toBe(code);
  });

  it("does not answer a contract error with an invoice sentence", () => {
    expect(contractErrorFrom({ message: "invoice_conflict" })).toBeNull();
  });
});
