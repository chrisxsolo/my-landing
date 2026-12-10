// Shared setup for the client payment report tests, which run against a real
// local Postgres. Synthetic clients only.

import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resetDb, service } from "./helpers";
import { INVOICE_EVENTS_TABLE, LEDGER_TABLE } from "@/lib/invoices/constants";
import { InvoiceError } from "@/lib/invoices/errors";
import { blankInvoice } from "@/lib/invoices/fromDraft";
import { submitPaymentReport } from "@/lib/invoices/paymentReports";
import { retainerSchedule } from "@/lib/invoices/schedule";
import { loadInvoiceSettings, saveInvoiceSettings } from "@/lib/invoices/settings";
import { issueInvoice, loadInvoiceRecord, saveInvoice } from "@/lib/invoices/store";
import { paymentReportSchema, type InvoiceContent, type InvoiceRecord, type InvoiceSettings } from "@/lib/invoices/types";

export const TODAY = "2027-03-10";
export const TOTAL = 50000;
/** The payment settings every test starts from; set by prepareReportTests. */
export let settings: InvoiceSettings;

/** A clean database with both payment methods set up. Call once, in beforeAll. */
export async function prepareReportTests(): Promise<void> {
  resetDb();
  settings = await saveInvoiceSettings(service, {
    ...(await loadInvoiceSettings(service)), accepted_methods: ["zelle", "venmo"], recipient_name: "Synthetic Studio Owner",
    zelle_recipient: "pay@example.com", venmo_username: "@synthetic-studio",
  });
}

export function content(inquiryId: number | null = null): InvoiceContent {
  const items = [{ kind: "package" as const, catalog_key: "engagement", name: "Engagement Session", description: "", quantity: 1, unit_cents: TOTAL }];
  return {
    fields: { ...blankInvoice(TODAY).fields, inquiry_id: inquiryId, client_name: "Synthetic Client", client_email: "synthetic@example.com", service_key: "engagement", service_label: "Engagement photography", session_date: "2027-06-12", location: "Pier 7, San Francisco", city: "San Francisco" },
    items, schedule: retainerSchedule(TOTAL, { retainerDue: "2027-03-12", balanceDue: "2027-06-12" }),
  };
}

export const load = async (id: string) => (await loadInvoiceRecord(service, id)) as InvoiceRecord;
export async function issued(inquiryId: number | null = null): Promise<InvoiceRecord> {
  const saved = await saveInvoice(service, null, 0, content(inquiryId));
  await issueInvoice(service, saved.id);
  return load(saved.id);
}

export const claim = (over: Record<string, unknown> = {}) => paymentReportSchema.parse({ idempotency_key: randomUUID(), method: "zelle", amount: "250.00", ...over });
export const file = (record: InvoiceRecord, over: Record<string, unknown> = {}) => submitPaymentReport(service, record, settings, claim(over), TODAY);
export const code = (error: unknown) => (error instanceof InvoiceError ? error.code : `not an InvoiceError: ${String(error)}`);
export const refused = (work: Promise<unknown>) => work.then(() => "accepted", code);

/** The database's own answer, with none of the server's earlier checks in the way. */
export async function rawSubmit(record: InvoiceRecord, over: Record<string, unknown> = {}) {
  const { data, error } = await service.rpc("submit_invoice_payment_report", {
    p_invoice_id: record.invoice.id, p_link_version: record.invoice.link_version, p_idempotency_key: randomUUID(), p_method: "zelle",
    p_amount_cents: 25000, p_payer_name: "", p_reference: "", ...over,
  });
  return error ? error.message : (data as { outcome: string }).outcome;
}

// The owner's view of the local test database, for the two things the server's own key cannot read here:
// the review queue's row count, and the scheduler's tick.
const DB_URL = process.env.SUPABASE_TEST_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
export function sqlScalar(query: string): string {
  if (!/@(127\.0\.0\.1|localhost):/.test(DB_URL)) throw new Error("Refusing to run against a database that is not local.");
  return execFileSync("psql", [DB_URL, "-v", "ON_ERROR_STOP=1", "-Atq", "-c", query], { stdio: "pipe" }).toString().trim();
}

/** Everything that counts as money, or could become it: the ledger and the provider review queue. */
export async function money() {
  const ledger = await service.from(LEDGER_TABLE).select("id, amount_cents, status");
  if (ledger.error) throw new Error(ledger.error.message);
  return {
    ledgerRows: ledger.data.length,
    ledgerActiveCents: ledger.data.filter((row) => row.status === "active").reduce((sum, row) => sum + row.amount_cents, 0),
    staged: Number(sqlScalar("select count(*) from public.payments_staging")),
  };
}

export const events = async (invoiceId: string) => {
  const { data, error } = await service.from(INVOICE_EVENTS_TABLE).select("kind, actor, detail").eq("invoice_id", invoiceId).order("id");
  if (error) throw error;
  return data;
};
export const payment = (key: string, amount = "250.00") => ({ idempotency_key: key, amount, method: "Zelle" as const, received_on: "2026-12-01", reference: "", note: "", confirm_duplicate: true, allow_overpayment: false });
