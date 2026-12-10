// Practice invoices and contracts against a real Postgres. The rules that keep
// a rehearsal away from real clients, real bookings and real money live in
// the database, so they are tested here. Synthetic addresses only.

import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { service } from "./helpers";
import { resetDb } from "./helpers";
import { STUDIO, TODAY, fields as contractFields, issued as issuedContract } from "./contractFixtures";
import { CONTRACTS_TABLE, CONTRACT_EMAILS_TABLE, CONTRACT_TEMPLATES_TABLE, CONTRACT_VERIFICATIONS_TABLE } from "@/lib/contracts/constants";
import { createReplacementContract } from "@/lib/contracts/create";
import { sendAutomaticConfirmation, sendContractEmail, type ContractEmailContext } from "@/lib/contracts/emailSend";
import { issueDraftContract } from "@/lib/contracts/issue";
import { saveContractSettings } from "@/lib/contracts/settings";
import { STARTER_TEMPLATE_BODY, STARTER_TEMPLATE_NAME } from "@/lib/contracts/starterTemplate";
import { createPracticeContract, loadContractRecord, saveContract } from "@/lib/contracts/store";
import type { ContractRecord } from "@/lib/contracts/types";
import { startVerification } from "@/lib/contracts/verification";
import { invoiceMetrics, summarizeInvoice } from "@/lib/invoices/adminView";
import { INVOICES_TABLE, INVOICE_EMAILS_TABLE, INVOICE_PAYMENT_REPORTS_TABLE, INVOICE_PRACTICE_PAYMENTS_TABLE, LEDGER_TABLE } from "@/lib/invoices/constants";
import { duplicateInvoice } from "@/lib/invoices/create";
import { sendInvoiceEmail, type EmailContext } from "@/lib/invoices/emailSend";
import { InvoiceError } from "@/lib/invoices/errors";
import { recordInvoicePayment, reverseInvoicePayment } from "@/lib/invoices/payments";
import { issueInvoice, listInvoiceRecords, loadInvoiceEvents, loadInvoiceRecord, saveInvoice, voidInvoice } from "@/lib/invoices/store";
import type { InvoiceRecord, RecordPaymentInput } from "@/lib/invoices/types";
import { PRACTICE_CLIENT_NAME, PRACTICE_SUBJECT_TAG } from "@/lib/practice/constants";
import { listPracticeDocuments, practiceInvoiceContent, resetPracticeDocuments, startPracticeContract, startPracticeInvoice } from "@/lib/practice/documents";

const OWNER = "owner@example.com";
const STRANGER = "someone-else@example.com";

/** The Gmail account the studio is connected to, as the database sees it. Local test database only. */
function connectGmail(email: string | null) {
  const url = process.env.SUPABASE_TEST_DB_URL ?? "";
  if (!/@(127\.0\.0\.1|localhost)[:/]/.test(url)) throw new Error("connectGmail only ever runs against the local test database");
  const sql = email === null
    ? "delete from public.gmail_credentials where id = 1"
    : `insert into public.gmail_credentials (id, access_token, expiry_date, email) values (1, 'test-token', 0, '${email}') on conflict (id) do update set email = excluded.email`;
  execFileSync("psql", [url, "-q", "-v", "ON_ERROR_STOP=1", "-c", sql], { stdio: "pipe" });
}

beforeAll(async () => {
  resetDb();
  connectGmail(OWNER);
  process.env.CLIENT_LINK_SECRET = "integration-test-secret";
  // The live site: the one place a real client email could leave from.
  process.env.VERCEL_ENV = "production";
  await saveContractSettings(service, STUDIO);
  // Real payment details exist, so a refusal below is the practice rule and not a missing setting.
  const settings = await service.from("invoice_settings").update({ accepted_methods: ["zelle"], zelle_recipient: "pay@example.com" }).eq("id", 1);
  if (settings.error) throw settings.error;
  const { error } = await service.from(CONTRACT_TEMPLATES_TABLE).insert({ name: STARTER_TEMPLATE_NAME, body: STARTER_TEMPLATE_BODY, service_keys: [], countersign_required: true });
  if (error) throw error;
});

const code = (error: unknown) => (error instanceof InvoiceError ? error.code : `not an InvoiceError: ${String((error as { message?: string })?.message ?? error)}`);
const failure = (work: PromiseLike<unknown>) => Promise.resolve(work).then(() => "no error", code);
/** The database's own words for a refused write made around the application. */
const refusal = async (work: PromiseLike<{ error: { message: string } | null }>) => (await work).error?.message ?? "no error";
const loadInvoice = async (id: string) => (await loadInvoiceRecord(service, id)) as InvoiceRecord;
const loadContract = async (id: string) => (await loadContractRecord(service, id)) as ContractRecord;
const payment = (amount: string, over: Partial<RecordPaymentInput> = {}): RecordPaymentInput => ({
  idempotency_key: randomUUID(), amount, method: "Zelle", received_on: "2026-12-01", reference: "", note: "", confirm_duplicate: false, allow_overpayment: false, ...over,
});

async function practiceInvoice(issue = false): Promise<InvoiceRecord> {
  const started = await startPracticeInvoice(service, TODAY, OWNER, true);
  if (issue) await issueInvoice(service, started.id);
  return loadInvoice(started.id);
}

async function realInvoice(): Promise<InvoiceRecord> {
  const content = practiceInvoiceContent(TODAY, OWNER);
  const saved = await saveInvoice(service, null, 0, { ...content, fields: { ...content.fields, client_name: "Synthetic Client", client_email: "synthetic@example.com" } });
  await issueInvoice(service, saved.id);
  return loadInvoice(saved.id);
}

async function inquiry(): Promise<number> {
  const { data, error } = await service.from("inquiries").insert({ name: "Synthetic Client", email: "synthetic@example.com", message: "Synthetic test inquiry." }).select("id").single();
  if (error) throw error;
  return data.id as number;
}

interface Mailbox { context: EmailContext; sentTo: string[]; subjects: string[] }

function mailbox(gmailAddress = OWNER): Mailbox {
  const sentTo: string[] = [];
  const subjects: string[] = [];
  const gmailFetch = (async (_url: unknown, init?: RequestInit) => {
    const raw = Buffer.from((JSON.parse(String(init?.body)) as { raw: string }).raw, "base64url").toString("utf8");
    sentTo.push(/^To: (.+)$/m.exec(raw)?.[1] ?? "");
    subjects.push(/^Subject: (.+)$/m.exec(raw)?.[1] ?? "");
    return new Response(JSON.stringify({ id: `gmail-${sentTo.length}` }), { status: 200 });
  }) as typeof fetch;
  return {
    sentTo, subjects,
    context: { db: service, today: TODAY, origin: "http://localhost:3000", gmail: { tokens: async () => ({ access_token: "t", refresh_token: "r", expiry_date: 0, email: gmailAddress }), fetch: gmailFetch } },
  };
}

const message = (kind: "invoice" | "reminder" | "receipt" = "invoice") => ({ kind, idempotency_key: randomUUID(), subject: "Invoice", message: "Hi,", confirm_resend: true });

describe("starting a practice document", () => {
  it("makes a draft marked practice, numbered from the practice range, for the practice client", async () => {
    const record = await practiceInvoice();
    expect(record.invoice).toMatchObject({ is_practice: true, status: "draft", client_name: PRACTICE_CLIENT_NAME, client_email: OWNER, inquiry_id: null, client_session_id: null, total_cents: 10_000 });
    expect(record.invoice.invoice_number).toBeGreaterThanOrEqual(900001);
    expect(record.schedule.map((row) => row.amount_cents)).toEqual([5_000, 5_000]);
    expect(record.schedule[0].due_date).not.toBe(record.schedule[1].due_date);
  });

  it("reuses the open practice draft instead of making another", async () => {
    await resetPracticeDocuments(service);
    const first = await startPracticeInvoice(service, TODAY, OWNER, false);
    const again = await startPracticeInvoice(service, TODAY, OWNER, false);
    expect(first.reused).toBe(false);
    expect(again).toEqual({ id: first.id, number: first.number, reused: true });
    const contract = await startPracticeContract(service, TODAY, OWNER, false);
    expect(await startPracticeContract(service, TODAY, OWNER, false)).toEqual({ id: contract.id, number: contract.number, reused: true });
    const documents = await listPracticeDocuments(service);
    expect(documents.invoices.filter((row) => row.status === "draft")).toHaveLength(1);
    expect(documents.contracts.filter((row) => row.status === "draft")).toHaveLength(1);
  });

  it("builds the practice contract from the studio's own template and it is ready to send", async () => {
    const started = await startPracticeContract(service, TODAY, OWNER, true);
    const record = await loadContract(started.id);
    expect(record.contract).toMatchObject({ is_practice: true, status: "draft", client_name: PRACTICE_CLIENT_NAME, client_email: OWNER, inquiry_id: null, body: STARTER_TEMPLATE_BODY });
    expect(record.contract.contract_number).toBeGreaterThanOrEqual(900001);
    await issueDraftContract(service, record, STUDIO, TODAY);
    expect((await loadContract(started.id)).contract.status).toBe("sent");
  });

  it("copies a practice invoice as another practice draft, and a real one as a real draft, with no payment and no past deadline", async () => {
    const practice = await practiceInvoice(true);
    await recordInvoicePayment(service, practice, payment("50.00"));
    const copy = await loadInvoice((await duplicateInvoice(service, await loadInvoice(practice.invoice.id), TODAY)).id);
    expect(copy.invoice).toMatchObject({ is_practice: true, status: "draft", client_email: OWNER, total_cents: 10_000, issue_date: TODAY, sent_at: null });
    expect(copy.invoice.invoice_number).toBeGreaterThan(practice.invoice.invoice_number);
    expect(copy.payments).toEqual([]);
    expect(copy.schedule.map((row) => [row.amount_cents, row.due_date])).toEqual(practice.schedule.map((row) => [row.amount_cents, row.due_date]));

    const real = await realInvoice();
    const later = "2099-01-01";

    // A copy never becomes a second live invoice on a booking. Only the replacement for a void invoice keeps the booking.
    const booking = await inquiry();
    const content = practiceInvoiceContent(TODAY, OWNER);
    const linkedFields = { ...content.fields, client_name: "Synthetic Client", client_email: "synthetic@example.com", inquiry_id: booking };
    const linked = await saveInvoice(service, null, 0, { ...content, fields: linkedFields });
    await issueInvoice(service, linked.id);
    expect((await loadInvoice((await duplicateInvoice(service, await loadInvoice(linked.id), TODAY)).id)).invoice.inquiry_id).toBeNull();
    await voidInvoice(service, linked.id, "Replaced");
    const replacement = await loadInvoice((await duplicateInvoice(service, await loadInvoice(linked.id), TODAY)).id);
    expect(replacement.invoice).toMatchObject({ inquiry_id: booking, status: "draft", link_version: 1, view_count: 0, pricing_snapshot: null });
    expect((await loadInvoice((await duplicateInvoice(service, await loadInvoice(linked.id), TODAY)).id)).invoice.inquiry_id).toBeNull();
    const realCopy = await loadInvoice((await duplicateInvoice(service, real, later)).id);
    expect(realCopy.invoice).toMatchObject({ is_practice: false, status: "draft", client_email: "synthetic@example.com", issue_date: later, due_date: null });
    expect(realCopy.invoice.invoice_number).toBeLessThan(900001);
    expect(realCopy.schedule.map((row) => [row.amount_cents, row.due_date])).toEqual([[5_000, null], [5_000, null]]);
    expect((await loadInvoice(real.invoice.id)).invoice.status).toBe("sent");
  });

  it("leaves real invoice and contract numbers without a gap", async () => {
    const before = await realInvoice();
    await practiceInvoice();
    await practiceInvoice();
    const after = await realInvoice();
    expect(after.invoice.invoice_number).toBe(before.invoice.invoice_number + 1);
    expect(after.invoice.is_practice).toBe(false);
  });
});

describe("the practice flag", () => {
  it("cannot be removed from a practice invoice, or put on a real one, by any write", async () => {
    const practice = await practiceInvoice();
    const real = await realInvoice();
    expect(await refusal(service.from(INVOICES_TABLE).update({ is_practice: false }).eq("id", practice.invoice.id))).toContain("practice_flag_locked");
    expect(await refusal(service.from(INVOICES_TABLE).update({ is_practice: true }).eq("id", real.invoice.id))).toContain("practice_flag_locked");
    // A save that asks for it is simply not listened to.
    const fields = { ...practiceInvoiceContent(TODAY, OWNER).fields, is_practice: false } as unknown as InvoiceRecord["invoice"];
    await saveInvoice(service, practice.invoice.id, practice.invoice.revision, { fields, items: practice.items, schedule: practice.schedule });
    expect((await loadInvoice(practice.invoice.id)).invoice.is_practice).toBe(true);
  });

  it("cannot be faked with a practice number on a real invoice", async () => {
    expect(await refusal(service.from(INVOICES_TABLE).insert({ invoice_number: 900999 }))).toContain("invoices_practice_number_range");
    expect(await refusal(service.from(INVOICES_TABLE).insert({ is_practice: true, invoice_number: 2999 }))).toContain("invoices_practice_number_range");
  });

  it("cannot be changed on a contract either, draft or sent", async () => {
    const practice = await loadContract((await startPracticeContract(service, TODAY, OWNER, true)).id);
    const real = await issuedContract();
    expect(await refusal(service.from(CONTRACTS_TABLE).update({ is_practice: false }).eq("id", practice.contract.id))).toContain("practice_flag_locked");
    expect(await refusal(service.from(CONTRACTS_TABLE).update({ is_practice: true }).eq("id", real.contract.id))).toContain("practice_flag_locked");
  });
});

describe("a practice document and real records", () => {
  it("cannot be linked to a booking", async () => {
    const practice = await practiceInvoice();
    const booking = await inquiry();
    const fields = { ...practiceInvoiceContent(TODAY, OWNER).fields, inquiry_id: booking };
    expect(await failure(saveInvoice(service, practice.invoice.id, practice.invoice.revision, { fields, items: practice.items, schedule: practice.schedule }))).toBe("practice_no_booking_link");
    expect(await refusal(service.from(INVOICES_TABLE).update({ inquiry_id: booking }).eq("id", practice.invoice.id))).toContain("practice_no_booking_link");

    const contract = await loadContract((await startPracticeContract(service, TODAY, OWNER, true)).id);
    expect(await failure(saveContract(service, contract.contract.id, contract.contract.revision, contractFields({ inquiry_id: booking })))).toBe("practice_no_booking_link");
    const { data } = await service.from("inquiries").select("invoice_sent_at,contract_sent_at").eq("id", booking).single();
    expect(data).toEqual({ invoice_sent_at: null, contract_sent_at: null });
  });

  it("cannot be linked across: practice contract to real invoice, or real contract to practice invoice", async () => {
    const practice = await practiceInvoice();
    const real = await realInvoice();
    const practiceContract = await loadContract((await startPracticeContract(service, TODAY, OWNER, true)).id);
    expect(await failure(saveContract(service, practiceContract.contract.id, practiceContract.contract.revision, contractFields({ invoice_id: real.invoice.id })))).toBe("practice_cross_link");
    expect(await failure(saveContract(service, null, 0, contractFields({ invoice_id: practice.invoice.id })))).toBe("practice_cross_link");
    // Practice to practice is allowed.
    await saveContract(service, practiceContract.contract.id, practiceContract.contract.revision, contractFields({ invoice_id: practice.invoice.id, client_email: OWNER }));
    expect((await loadContract(practiceContract.contract.id)).contract.invoice_id).toBe(practice.invoice.id);
  });

  it("is replaced by another practice contract, never a real one", async () => {
    const started = await startPracticeContract(service, TODAY, OWNER, true);
    await issueDraftContract(service, await loadContract(started.id), STUDIO, TODAY);
    const replacement = await createReplacementContract(service, await loadContract(started.id));
    const record = await loadContract(replacement.id);
    expect(record.contract).toMatchObject({ is_practice: true, supersedes_id: started.id, status: "draft", client_email: OWNER });
    expect(record.contract.contract_number).toBeGreaterThanOrEqual(900001);
    // A real contract cannot claim to replace a practice one.
    expect(await failure(saveContract(service, null, 0, contractFields(), started.id))).toBe("practice_cross_link");
    expect(await failure(createPracticeContract(service, contractFields(), (await issuedContract()).contract.id))).toBe("practice_cross_link");
  });
});

describe("practice money", () => {
  it("is recorded on the invoice and never reaches the ledger", async () => {
    const ledgerBefore = (await service.from(LEDGER_TABLE).select("id", { count: "exact", head: true })).count ?? 0;
    const record = await practiceInvoice(true);
    const first = await recordInvoicePayment(service, record, payment("50.00"));
    expect(first).toMatchObject({ outcome: "recorded", paidCents: 5_000, bookingUpdated: false });
    const after = await loadInvoice(record.invoice.id);
    expect(after.payments).toMatchObject([{ amount_cents: 5_000, status: "active", source: "practice", inquiry_id: null }]);
    expect((await service.from(LEDGER_TABLE).select("id", { count: "exact", head: true })).count ?? 0).toBe(ledgerBefore);
    expect((await service.from(LEDGER_TABLE).select("id").eq("invoice_id", record.invoice.id)).data).toEqual([]);
    expect((await loadInvoiceEvents(service, record.invoice.id)).some((event) => event.kind === "payment_recorded" && event.detail.practice === true)).toBe(true);
  });

  it("keeps the same rules as real money: one payment per request, no overpayment, a reason to reverse", async () => {
    const record = await practiceInvoice(true);
    const once = payment("50.00");
    const first = await recordInvoicePayment(service, record, once);
    expect(await recordInvoicePayment(service, await loadInvoice(record.invoice.id), once)).toMatchObject({ outcome: "already_recorded", paidCents: 5_000 });
    expect(await failure(recordInvoicePayment(service, await loadInvoice(record.invoice.id), payment("60.00")))).toBe("invoice_overpayment");
    expect(await failure(voidInvoice(service, record.invoice.id, "Practice reset"))).toBe("invoice_has_payments");
    if (first.outcome === "possible_duplicate") throw new Error("a practice payment is never checked against the ledger");
    expect(await failure(reverseInvoicePayment(service, record.invoice.id, first.paymentId, " ", true))).toBe("invoice_reversal_needs_reason");
    await reverseInvoicePayment(service, record.invoice.id, first.paymentId, "Recorded by mistake", true);
    expect((await loadInvoice(record.invoice.id)).payments[0].status).toBe("voided");
  });

  it("cannot be written into the ledger by any route around the application", async () => {
    const practice = await practiceInvoice(true);
    const row = { client_name: "x", client_email: OWNER, amount: "$50.00", amount_cents: 5_000, method: "Zelle", payment_type: "deposit_1", status: "active", paid_at: new Date().toISOString(), fingerprint: randomUUID() };
    expect(await refusal(service.from(LEDGER_TABLE).insert({ ...row, invoice_id: practice.invoice.id }))).toContain("practice_invoice_no_ledger");
    const loose = await service.from(LEDGER_TABLE).insert(row).select("id").single();
    if (loose.error) throw loose.error;
    expect(await refusal(service.from(LEDGER_TABLE).update({ invoice_id: practice.invoice.id }).eq("id", loose.data.id))).toContain("practice_invoice_no_ledger");
    expect(await refusal(service.rpc("record_invoice_payment", {
      p_invoice_id: practice.invoice.id, p_amount_cents: 5_000, p_method: "Zelle", p_paid_at: new Date().toISOString(), p_payment_type: "deposit_1",
      p_note: "", p_fingerprint: randomUUID(), p_source_txn_id: "x",
    }))).toContain("practice_invoice_no_ledger");
  });

  it("cannot be put on a real invoice", async () => {
    const real = await realInvoice();
    expect(await refusal(service.rpc("record_practice_invoice_payment", {
      p_invoice_id: real.invoice.id, p_amount_cents: 5_000, p_method: "Zelle", p_paid_at: new Date().toISOString(), p_payment_type: "deposit_1", p_note: "", p_idempotency_key: "k",
    }))).toContain("practice_payment_real_invoice");
    expect(await refusal(service.from(INVOICE_PRACTICE_PAYMENTS_TABLE).insert({ invoice_id: real.invoice.id, amount_cents: 5_000, paid_at: new Date().toISOString(), idempotency_key: "k" }))).toContain("practice_payment_real_invoice");
    // A real invoice's payments still go to the ledger, exactly as before.
    expect(await recordInvoicePayment(service, real, payment("50.00", { confirm_duplicate: true }))).toMatchObject({ outcome: "recorded", paidCents: 5_000 });
    expect((await service.from(LEDGER_TABLE).select("id").eq("invoice_id", real.invoice.id)).data).toHaveLength(1);
  });

  it("is left out of what is owed and what came in", async () => {
    const practice = await practiceInvoice(true);
    await recordInvoicePayment(service, practice, payment("50.00", { received_on: TODAY }));
    const records = await listInvoiceRecords(service);
    const summaries = records.map((record) => summarizeInvoice(record, TODAY));
    const real = records.filter((record) => !record.invoice.is_practice);
    expect(invoiceMetrics(records, summaries, TODAY)).toEqual(invoiceMetrics(real, real.map((record) => summarizeInvoice(record, TODAY)), TODAY));
  });

  it("takes no client payment report, so no studio notice is ever queued", async () => {
    const practice = await practiceInvoice(true);
    expect(await refusal(service.rpc("submit_invoice_payment_report", {
      p_invoice_id: practice.invoice.id, p_link_version: practice.invoice.link_version, p_idempotency_key: randomUUID(), p_method: "zelle",
      p_amount_cents: 5_000, p_payer_name: "Practice", p_reference: "",
    }))).toContain("payment_report_not_payable");
    expect((await service.from(INVOICE_PAYMENT_REPORTS_TABLE).select("id").eq("invoice_id", practice.invoice.id)).data).toEqual([]);
  });
});

describe("practice emails on the live site", () => {
  it("send the invoice, the reminder path and the receipt to the connected Gmail address only, tagged", async () => {
    const box = mailbox();
    const record = await practiceInvoice();
    expect(await sendInvoiceEmail(box.context, record, message())).toEqual({ outcome: "sent", to: OWNER });
    const issued = await loadInvoice(record.invoice.id);
    expect(issued.invoice.status).toBe("sent");
    await recordInvoicePayment(service, issued, payment("50.00"));
    expect(await sendInvoiceEmail(box.context, await loadInvoice(record.invoice.id), message("receipt"))).toEqual({ outcome: "sent", to: OWNER });
    expect(box.sentTo).toEqual([OWNER, OWNER]);
    expect(box.subjects.every((subject) => subject.includes(PRACTICE_SUBJECT_TAG))).toBe(true);
  });

  it("refuse an invoice whose address was changed underneath, before it is issued or recorded", async () => {
    const box = mailbox();
    const record = await practiceInvoice();
    const { error } = await service.from(INVOICES_TABLE).update({ client_email: STRANGER }).eq("id", record.invoice.id);
    if (error) throw error;
    expect(await failure(sendInvoiceEmail(box.context, await loadInvoice(record.invoice.id), message()))).toBe("practice_recipient_mismatch");
    expect(box.sentTo).toEqual([]);
    expect((await loadInvoice(record.invoice.id)).invoice.status).toBe("draft");
    expect((await service.from(INVOICE_EMAILS_TABLE).select("id").eq("invoice_id", record.invoice.id)).data).toEqual([]);
  });

  it("refuse a contract, its sign-in code and its confirmation for any other address", async () => {
    await saveContractSettings(service, { ...STUDIO, confirmation_emails_enabled: true });
    const box = mailbox();
    const started = await startPracticeContract(service, TODAY, OWNER, true);
    const tamper = await service.from(CONTRACTS_TABLE).update({ client_email: STRANGER }).eq("id", started.id);
    if (tamper.error) throw tamper.error;
    const draft = await loadContract(started.id);
    const email: ContractEmailContext = box.context;
    expect(await failure(sendContractEmail(email, draft, { ...message(), kind: "contract" }))).toBe("practice_recipient_mismatch");
    expect((await loadContract(started.id)).contract.status).toBe("draft");
    expect((await service.from(CONTRACT_EMAILS_TABLE).select("id").eq("contract_id", started.id)).data).toEqual([]);

    // Issued without an email, then asked for a sign-in code: still refused, and no code is created.
    await issueDraftContract(service, draft, STUDIO, TODAY);
    const sent = await loadContract(started.id);
    expect(await failure(startVerification(email, sent))).toBe("practice_recipient_mismatch");
    expect((await service.from(CONTRACT_VERIFICATIONS_TABLE).select("id").eq("contract_id", started.id)).data).toEqual([]);
    await sendAutomaticConfirmation(email, started.id, "signed");
    expect(box.sentTo).toEqual([]);
    await saveContractSettings(service, STUDIO);
  });

  it("send a contract and its sign-in code to the connected Gmail address, tagged", async () => {
    const box = mailbox();
    const started = await startPracticeContract(service, TODAY, OWNER, true);
    expect(await sendContractEmail(box.context, await loadContract(started.id), { ...message(), kind: "contract" })).toEqual({ outcome: "sent", to: OWNER });
    expect(await startVerification(box.context, await loadContract(started.id))).toEqual({ sentTo: "o•••@example.com" });
    expect(box.sentTo).toEqual([OWNER, OWNER]);
    expect(box.subjects.every((subject) => subject.includes(PRACTICE_SUBJECT_TAG))).toBe(true);
  });

  it("are held to the connected Gmail address by the database too, whatever code is running", async () => {
    const invoice = await practiceInvoice(true);
    const contract = await startPracticeContract(service, TODAY, OWNER, true);
    const claim = (to: string) => ({ kind: "invoice", idempotency_key: randomUUID(), to_email: to, subject: "s" });
    expect(await refusal(service.from(INVOICE_EMAILS_TABLE).insert({ ...claim(STRANGER), invoice_id: invoice.invoice.id }))).toContain("practice_recipient_mismatch");
    expect(await refusal(service.from(CONTRACT_EMAILS_TABLE).insert({ ...claim(STRANGER), kind: "contract", contract_id: contract.id }))).toContain("practice_recipient_mismatch");
    const codeRow = { contract_id: contract.id, code_hash: "x".repeat(64), expires_at: new Date(Date.now() + 60_000).toISOString() };
    expect(await refusal(service.from(CONTRACT_VERIFICATIONS_TABLE).insert({ ...codeRow, email: STRANGER }))).toContain("practice_recipient_mismatch");
    expect(await refusal(service.from(INVOICE_EMAILS_TABLE).insert({ ...claim(` ${OWNER.toUpperCase()} `), invoice_id: invoice.invoice.id }))).toBe("no error");

    // Gmail reconnected as someone else, or disconnected: nothing practice can be claimed for the old address.
    connectGmail("new-owner@example.com");
    expect(await refusal(service.from(INVOICE_EMAILS_TABLE).insert({ ...claim(OWNER), invoice_id: invoice.invoice.id }))).toContain("practice_recipient_mismatch");
    connectGmail(null);
    expect(await refusal(service.from(CONTRACT_VERIFICATIONS_TABLE).insert({ ...codeRow, email: OWNER }))).toContain("practice_recipient_mismatch");
    connectGmail(OWNER);

    // A real invoice's email is not this rule's business.
    const real = await realInvoice();
    expect(await refusal(service.from(INVOICE_EMAILS_TABLE).insert({ ...claim("synthetic@example.com"), invoice_id: real.invoice.id }))).toBe("no error");
  });

  it("carry on with a draft only when it is addressed to the Gmail account connected now", async () => {
    await resetPracticeDocuments(service);
    const first = await startPracticeInvoice(service, TODAY, OWNER, false);
    const moved = await startPracticeInvoice(service, TODAY, "new-owner@example.com", false);
    expect(moved.reused).toBe(false);
    expect(moved.id).not.toBe(first.id);
    expect(await startPracticeInvoice(service, TODAY, OWNER, false)).toMatchObject({ id: first.id, reused: true });
  });

  it("still send a real invoice to its real client", async () => {
    const box = mailbox();
    const real = await realInvoice();
    expect(await sendInvoiceEmail(box.context, real, message())).toEqual({ outcome: "sent", to: "synthetic@example.com" });
    expect(box.subjects[0]).not.toContain(PRACTICE_SUBJECT_TAG);
  });
});

describe("clearing practice documents", () => {
  it("deletes drafts, voids and keeps what was issued or paid, and touches nothing real", async () => {
    const real = await realInvoice();
    const realContract = await issuedContract();
    const draft = await practiceInvoice();
    const paid = await practiceInvoice(true);
    await recordInvoicePayment(service, paid, payment("50.00"));
    const contract = await startPracticeContract(service, TODAY, OWNER, true);
    await issueDraftContract(service, await loadContract(contract.id), STUDIO, TODAY);

    const result = await resetPracticeDocuments(service);
    expect(result.deleted).toBeGreaterThanOrEqual(1);
    expect(result.voided).toBeGreaterThanOrEqual(2);
    expect(await loadInvoiceRecord(service, draft.invoice.id)).toBeNull();
    const kept = await loadInvoice(paid.invoice.id);
    expect(kept.invoice.status).toBe("void");
    expect(kept.payments).toMatchObject([{ status: "voided" }]);
    expect((await loadContract(contract.id)).contract.status).toBe("void");
    expect((await loadInvoice(real.invoice.id)).invoice.status).toBe("sent");
    expect((await loadContract(realContract.contract.id)).contract.status).toBe("sent");

    const left = await listPracticeDocuments(service);
    expect([...left.invoices, ...left.contracts].every((row) => row.status === "void")).toBe(true);
    // Running it again changes nothing.
    expect(await resetPracticeDocuments(service)).toMatchObject({ deleted: 0, voided: 0 });
  });
});
