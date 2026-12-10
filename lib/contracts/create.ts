// Server-only: starting a contract, from a booking or from a template alone.
// A new contract is always a draft: nothing here issues it or emails anyone.

import type { SupabaseClient } from "@supabase/supabase-js";
import { BOOKING_INQUIRY_COLUMNS, INQUIRIES_TABLE, resolveBooking } from "../extension/bookingResolution";
import { NO_FACTS, type InvoiceDraft, type InvoiceInquiry, type SessionFacts } from "../invoiceDraft/types";
import { serviceLabelFor } from "../invoices/rateCard";
import { listInvoicesForInquiry } from "../invoices/store";
import type { InvoiceRecord } from "../invoices/types";
import { ContractError, throwContractError } from "./errors";
import { contractServicesFor, type ContractServices } from "./serviceDescription";
import { createPracticeContract, listContractsForInquiry, saveContract, type SavedContract } from "./store";
import { listTemplates, loadTemplate, templateForService } from "./templates";
import type { ContractFieldsInput, ContractRecord, ContractSettings, ContractTemplateRow } from "./types";
import { variablesFromDraft, variablesFromInvoice } from "./variables";

const THREAD_UNREADABLE = "The email thread could not be read, so this contract was built from the inquiry form alone. Check the date, location and price against what was agreed.";
const NO_TEMPLATE = "There is no contract template yet. Add one under Templates first.";

export interface NewContractOptions {
  templateId: string | null;
  /** Set once the photographer has been told this booking already has a contract. */
  allowSecond: boolean;
}

interface Resolved { draft: InvoiceDraft; facts: SessionFacts; threadRead: boolean }

async function loadInquiry(db: SupabaseClient, inquiryId: number): Promise<InvoiceInquiry> {
  const { data, error } = await db.from(INQUIRIES_TABLE).select(BOOKING_INQUIRY_COLUMNS).eq("id", inquiryId).maybeSingle<InvoiceInquiry>();
  if (error) throwContractError("load booking", error);
  if (!data) throw new ContractError("contract_booking_not_found", 404, "That booking was not found.");
  return data;
}

/** The same resolution the invoice is priced from, and whether it had to work without the email thread. */
async function resolve(db: SupabaseClient, inquiry: InvoiceInquiry): Promise<Resolved> {
  const fromThread = await resolveBooking(db, inquiry).catch((error: unknown) => {
    console.error("[contracts] booking thread could not be read:", error instanceof Error ? error.name : "error");
    return null;
  });
  const resolved = fromThread ?? await resolveBooking(db, inquiry, { facts: NO_FACTS });
  if (!resolved.ok) throw new ContractError("contract_booking_unresolved", 422, "This booking could not be read automatically. Start a blank contract instead.");
  return { draft: resolved.draft, facts: resolved.facts, threadRead: fromThread !== null };
}

/** The Description of Services, or null when it cannot be vouched for: the photographer then writes it. */
function servicesFor(inquiry: InvoiceInquiry, { draft, facts }: Resolved): ContractServices | null {
  try {
    return contractServicesFor(inquiry, facts, { travelCents: draft.pricing.travel.amountCents ?? 0 });
  } catch (error) {
    console.error("[contracts] services description failed:", error instanceof Error ? error.name : "error");
    return null;
  }
}

export async function pickTemplate(db: SupabaseClient, templateId: string | null, serviceKey: string): Promise<ContractTemplateRow> {
  const template = templateId ? await loadTemplate(db, templateId) : templateForService(await listTemplates(db), serviceKey);
  if (!template) throw new ContractError("contract_no_template", 409, NO_TEMPLATE);
  return template;
}

function signBy(today: string, settings: ContractSettings): string | null {
  if (!settings.sign_within_days) return null;
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + settings.sign_within_days);
  return date.toISOString().slice(0, 10);
}

export function templateFields(template: ContractTemplateRow): Pick<ContractFieldsInput, "template_id" | "template_version" | "title" | "body" | "countersign_required"> {
  return { template_id: template.id, template_version: template.version, title: template.name, body: template.body, countersign_required: template.countersign_required };
}

/** The contract's content for a booking: the resolver's facts, with a live invoice's money and dates laid over them. */
function bookingFields(inquiry: InvoiceInquiry, resolved: Resolved, invoice: InvoiceRecord | null, template: ContractTemplateRow, today: string, settings: ContractSettings): ContractFieldsInput {
  const { draft, threadRead } = resolved;
  const serviceLabel = invoice?.invoice.service_label || serviceLabelFor(draft.session.serviceKey);
  const booking = variablesFromDraft(draft, servicesFor(inquiry, resolved), serviceLabel);
  return {
    ...templateFields(template),
    inquiry_id: inquiry.id,
    invoice_id: invoice?.invoice.id ?? null,
    client_name: (invoice?.invoice.client_name || draft.client.name).trim(),
    client_email: (invoice?.invoice.client_email || draft.client.email).trim().toLowerCase(),
    service_key: invoice?.invoice.service_key || draft.session.serviceKey,
    service_label: serviceLabel,
    session_date: invoice?.invoice.session_date ?? draft.session.date,
    variables: { ...booking.variables, ...(invoice ? variablesFromInvoice(invoice) : {}) },
    review_reasons: threadRead ? booking.reviewReasons : [THREAD_UNREADABLE, ...booking.reviewReasons],
    sign_by: signBy(today, settings),
  };
}

/**
 * A draft contract for a booking. A booking that already has a live contract
 * gets a second one only when the photographer says so.
 */
export async function createContractForInquiry(db: SupabaseClient, inquiryId: number, today: string, settings: ContractSettings, options: NewContractOptions): Promise<SavedContract> {
  const live = (await listContractsForInquiry(db, inquiryId)).filter(({ contract }) => contract.status !== "void" && !contract.superseded_by_id);
  if (live.length && !options.allowSecond) {
    throw new ContractError("contract_exists", 409, `This booking already has contract #${live[0].contract.contract_number}.`);
  }
  const inquiry = await loadInquiry(db, inquiryId);
  const resolved = await resolve(db, inquiry);
  const invoice = (await listInvoicesForInquiry(db, inquiryId)).find((record) => record.invoice.status !== "void") ?? null;
  const template = await pickTemplate(db, options.templateId, invoice?.invoice.service_key || resolved.draft.session.serviceKey);
  return saveContract(db, null, 0, bookingFields(inquiry, resolved, invoice, template, today, settings));
}

/**
 * A draft's booking details read again from its booking. Its wording,
 * template and signing requirement are kept exactly as they are.
 */
export async function refreshContractFromBooking(db: SupabaseClient, { contract }: ContractRecord, today: string, settings: ContractSettings): Promise<SavedContract> {
  if (contract.status !== "draft") throw new ContractError("contract_not_draft", 409, "Only a draft can be refreshed from its booking.");
  if (!contract.inquiry_id) throw new ContractError("contract_no_booking", 400, "This contract is not linked to a booking.");
  const inquiry = await loadInquiry(db, contract.inquiry_id);
  const resolved = await resolve(db, inquiry);
  const invoice = (await listInvoicesForInquiry(db, contract.inquiry_id)).find((record) => record.invoice.status !== "void") ?? null;
  const kept: ContractTemplateRow = {
    id: contract.template_id ?? "", version: contract.template_version ?? 1, name: contract.title, body: contract.body,
    countersign_required: contract.countersign_required, service_keys: [], archived_at: null, created_at: contract.created_at, updated_at: contract.updated_at,
  };
  const fields = bookingFields(inquiry, resolved, invoice, kept, today, settings);
  return saveContract(db, contract.id, contract.revision, { ...fields, template_id: contract.template_id, template_version: contract.template_version, sign_by: contract.sign_by });
}

/** A draft from a template with every booking field left to fill. */
export async function createBlankContract(db: SupabaseClient, templateId: string | null, today: string, settings: ContractSettings): Promise<SavedContract> {
  const template = await pickTemplate(db, templateId, "");
  return saveContract(db, null, 0, {
    ...templateFields(template), inquiry_id: null, invoice_id: null, client_name: "", client_email: "", service_key: "", service_label: "",
    session_date: null, variables: {}, review_reasons: [], sign_by: signBy(today, settings),
  });
}

/**
 * A new draft that will replace an issued contract. The original is left
 * exactly as it is; it is marked superseded only when the replacement is
 * sent, and the two stay linked.
 */
export async function createReplacementContract(db: SupabaseClient, { contract }: ContractRecord): Promise<SavedContract> {
  if (contract.status === "draft") throw new ContractError("contract_draft_not_replaceable", 409, "A draft can simply be edited.");
  if (contract.superseded_by_id) throw new ContractError("contract_already_replaced", 409, "This contract has already been replaced.");
  const fields: ContractFieldsInput = {
    inquiry_id: contract.inquiry_id, invoice_id: contract.invoice_id, template_id: contract.template_id, template_version: contract.template_version,
    title: contract.title, client_name: contract.client_name, client_email: contract.client_email, service_key: contract.service_key,
    service_label: contract.service_label, session_date: contract.session_date, variables: contract.variables, body: contract.body,
    countersign_required: contract.countersign_required, review_reasons: [], sign_by: null,
  };
  // A practice contract's replacement is practice too: the flag is set by the database, never copied by hand.
  return contract.is_practice ? createPracticeContract(db, fields, contract.id) : saveContract(db, null, 0, fields, contract.id);
}
