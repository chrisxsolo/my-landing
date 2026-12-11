// Server-only: the practice client's documents. Starting one, keeping its
// client locked to the practice identity, listing them and clearing them out.
// Nothing here issues a document or emails anyone.

import type { SupabaseClient } from "@supabase/supabase-js";
import { pickTemplate, templateFields } from "../contracts/create";
import { CONTRACTS_TABLE } from "../contracts/constants";
import { createPracticeContract, deleteContractDocument, voidContract } from "../contracts/store";
import type { ContractFieldsInput, ContractRow } from "../contracts/types";
import { INVOICES_TABLE, INVOICE_PRACTICE_PAYMENTS_TABLE } from "../invoices/constants";
import { addCalendarDays } from "../invoices/deadlinePresets";
import { formatLongDate } from "../invoices/document";
import { throwInvoiceError } from "../invoices/errors";
import { blankInvoice } from "../invoices/fromDraft";
import { formatCents } from "../invoices/money";
import { reverseInvoicePayment } from "../invoices/payments";
import { retainerSchedule } from "../invoices/schedule";
import { createPracticeInvoice, deleteInvoiceDocument, voidInvoice } from "../invoices/store";
import type { InvoiceContent, InvoiceFieldsInput, InvoiceRow } from "../invoices/types";
import {
  PRACTICE_CLIENT_NAME, PRACTICE_FINAL_DUE_DAYS, PRACTICE_FIRST_DUE_DAYS, PRACTICE_ITEM_NAME, PRACTICE_RESET_REASON,
  PRACTICE_SERVICE_LABEL, PRACTICE_SESSION_DAYS, PRACTICE_SIGN_BY_DAYS, PRACTICE_TOTAL_CENTS, isPracticeInbox,
} from "./constants";

export type PracticeKind = "invoice" | "contract";
/** `email` is the address the document carries, which is the practice inbox it was started under. */
export interface PracticeDocumentSummary { id: string; number: number; status: string; createdAt: string; email: string }
export interface PracticeDocuments { invoices: PracticeDocumentSummary[]; contracts: PracticeDocumentSummary[] }
export interface StartedPractice { id: string; number: number; reused: boolean }
export interface PracticeResetResult { deleted: number; voided: number; kept: number }

const LIST_LIMIT = 200;

/** The synthetic invoice: one $100.00 line, paid as $50.00 + $50.00, each with its own deadline. */
export function practiceInvoiceContent(today: string, inbox: string): InvoiceContent {
  const blank = blankInvoice(today);
  const finalDue = addCalendarDays(today, PRACTICE_FINAL_DUE_DAYS);
  return {
    fields: {
      ...blank.fields, client_name: PRACTICE_CLIENT_NAME, client_email: inbox, service_label: PRACTICE_SERVICE_LABEL,
      session_date: addCalendarDays(today, PRACTICE_SESSION_DAYS), due_date: finalDue,
    },
    items: [{ kind: "custom", catalog_key: "", name: PRACTICE_ITEM_NAME, description: "", quantity: 1, unit_cents: PRACTICE_TOTAL_CENTS }],
    schedule: retainerSchedule(PRACTICE_TOTAL_CENTS, { retainerDue: addCalendarDays(today, PRACTICE_FIRST_DUE_DAYS), balanceDue: finalDue }),
    pricingSnapshot: null,
  };
}

/** Synthetic values for every field a template can ask for, matching the practice invoice. */
export function practiceContractVariables(today: string): Record<string, string> {
  const [retainer, balance] = retainerSchedule(PRACTICE_TOTAL_CENTS, { retainerDue: null, balanceDue: null });
  return {
    CLIENT_ADDRESS: "Practice address (not a real client)",
    SESSION_TYPE: PRACTICE_SERVICE_LABEL,
    SESSION_DATE: formatLongDate(addCalendarDays(today, PRACTICE_SESSION_DAYS)),
    SESSION_TIME: "5:00 PM",
    SESSION_DURATION: "60 minutes",
    SESSION_LOCATION: "Practice location",
    CITY: "San Francisco",
    COUNTY: "San Francisco County",
    DESCRIPTION_OF_SERVICES: "Practice session. This is a rehearsal, not a real booking.",
    ADD_ONS: "None",
    DELIVERY_TIMELINE: "Practice timeline",
    TOTAL_FEE: formatCents(PRACTICE_TOTAL_CENTS),
    TRAVEL_FEE: formatCents(0),
    RETAINER: formatCents(retainer.amount_cents),
    RETAINER_DUE_DATE: formatLongDate(addCalendarDays(today, PRACTICE_FIRST_DUE_DAYS)),
    REMAINING: formatCents(balance.amount_cents),
    FINAL_DATE: formatLongDate(addCalendarDays(today, PRACTICE_FINAL_DUE_DAYS)),
  };
}

/**
 * What a save may change on a practice invoice. The client is always the
 * practice client at the practice inbox, and it is never tied to a booking,
 * whatever the request asked for.
 */
export function lockPracticeInvoiceFields(fields: InvoiceFieldsInput, stored: Pick<InvoiceRow, "client_email">, inbox: string | null): InvoiceFieldsInput {
  return { ...fields, inquiry_id: null, client_session_id: null, client_name: PRACTICE_CLIENT_NAME, client_email: inbox ?? stored.client_email };
}

export function lockPracticeContractFields(fields: ContractFieldsInput, stored: Pick<ContractRow, "client_email">, inbox: string | null): ContractFieldsInput {
  return { ...fields, inquiry_id: null, client_name: PRACTICE_CLIENT_NAME, client_email: inbox ?? stored.client_email };
}

async function practiceRows(db: SupabaseClient, table: string, numberColumn: string): Promise<PracticeDocumentSummary[]> {
  const { data, error } = await db.from(table).select(`id,${numberColumn},status,created_at,client_email`).eq("is_practice", true).is("deleted_at", null)
    .order("created_at", { ascending: false }).limit(LIST_LIMIT);
  if (error) throwInvoiceError("list practice documents", error);
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    id: String(row.id), number: Number(row[numberColumn]), status: String(row.status), createdAt: String(row.created_at), email: String(row.client_email ?? ""),
  }));
}

/** Every practice invoice and contract, newest first. */
export async function listPracticeDocuments(db: SupabaseClient): Promise<PracticeDocuments> {
  const [invoices, contracts] = await Promise.all([practiceRows(db, INVOICES_TABLE, "invoice_number"), practiceRows(db, CONTRACTS_TABLE, "contract_number")]);
  return { invoices, contracts };
}

/** The draft to carry on with. One addressed to an earlier Gmail account is passed over: it could not be sent from this one. */
const openDraft = (rows: readonly PracticeDocumentSummary[], inbox: string) => rows.find((row) => row.status === "draft" && isPracticeInbox(row.email, inbox)) ?? null;

/** Opens the practice invoice draft that is already there, or starts one. `fresh` always starts a new one. */
export async function startPracticeInvoice(db: SupabaseClient, today: string, inbox: string, fresh: boolean): Promise<StartedPractice> {
  const existing = fresh ? null : openDraft(await practiceRows(db, INVOICES_TABLE, "invoice_number"), inbox);
  if (existing) return { id: existing.id, number: existing.number, reused: true };
  const saved = await createPracticeInvoice(db, practiceInvoiceContent(today, inbox));
  return { id: saved.id, number: saved.invoice_number, reused: false };
}

/** Opens the practice contract draft that is already there, or starts one from the studio's own template. */
export async function startPracticeContract(db: SupabaseClient, today: string, inbox: string, fresh: boolean): Promise<StartedPractice> {
  const existing = fresh ? null : openDraft(await practiceRows(db, CONTRACTS_TABLE, "contract_number"), inbox);
  if (existing) return { id: existing.id, number: existing.number, reused: true };
  const template = await pickTemplate(db, null, "");
  const saved = await createPracticeContract(db, {
    ...templateFields(template), inquiry_id: null, invoice_id: null, client_name: PRACTICE_CLIENT_NAME, client_email: inbox,
    service_key: "", service_label: PRACTICE_SERVICE_LABEL, session_date: addCalendarDays(today, PRACTICE_SESSION_DAYS),
    variables: practiceContractVariables(today), review_reasons: [], sign_by: addCalendarDays(today, PRACTICE_SIGN_BY_DAYS),
  });
  return { id: saved.id, number: saved.contract_number, reused: false };
}

async function activePracticePaymentIds(db: SupabaseClient, invoiceId: string): Promise<number[]> {
  const { data, error } = await db.from(INVOICE_PRACTICE_PAYMENTS_TABLE).select("id").eq("invoice_id", invoiceId).eq("status", "active");
  if (error) throwInvoiceError("list practice payments", error);
  return (data ?? []).map((row) => Number(row.id));
}

async function clearInvoice(db: SupabaseClient, row: PracticeDocumentSummary): Promise<"deleted" | "voided" | "kept"> {
  if (row.status === "void") return "kept";
  if (row.status === "draft") { await deleteInvoiceDocument(db, row.id); return "deleted"; }
  for (const paymentId of await activePracticePaymentIds(db, row.id)) await reverseInvoicePayment(db, row.id, paymentId, PRACTICE_RESET_REASON, true);
  await voidInvoice(db, row.id, PRACTICE_RESET_REASON);
  return "voided";
}

async function clearContract(db: SupabaseClient, row: PracticeDocumentSummary): Promise<"deleted" | "voided" | "kept"> {
  if (row.status === "void") return "kept";
  if (row.status === "draft") { await deleteContractDocument(db, row.id); return "deleted"; }
  await voidContract(db, row.id, PRACTICE_RESET_REASON);
  return "voided";
}

/**
 * Clears the practice documents so the next rehearsal starts clean. Drafts
 * are deleted. Anything that was issued or signed is voided and kept, with
 * its history, never deleted. Only rows the database marks as practice are
 * touched: the list is read by that flag and by nothing else.
 */
export async function resetPracticeDocuments(db: SupabaseClient): Promise<PracticeResetResult> {
  const documents = await listPracticeDocuments(db);
  const result: PracticeResetResult = { deleted: 0, voided: 0, kept: 0 };
  const tally = (outcome: "deleted" | "voided" | "kept") => { result[outcome] += 1; };
  // Contracts first: a draft contract may point at a practice invoice.
  for (const row of documents.contracts) tally(await clearContract(db, row));
  for (const row of documents.invoices) tally(await clearInvoice(db, row));
  return result;
}
