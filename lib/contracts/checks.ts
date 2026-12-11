// What stands between a draft contract and a client. A blocker stops it
// going out; a warning is something to look at. Pure: no database, no clock.

import { parseMoneyToCents } from "../invoices/money";
import type { InvoiceRow } from "../invoices/types";
import { renderContractText, type RenderedContract } from "./template";
import type { ContractRow, ContractSettings } from "./types";
import { CONTRACT_FIELDS, CONTRACT_FIELD_KEYS, contractFieldLabel, contractValues } from "./variables";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SETTINGS_FIELDS = new Set(CONTRACT_FIELDS.filter((field) => field.source === "settings").map((field) => field.key));
const MIN_TEXT_CHARS = 200;
/** The blocker that stands for the whole review list; a screen that lists the items need not repeat it. */
export const REVIEW_BLOCKER = "Resolve the items marked for review.";

export interface ContractCheck {
  blockers: string[];
  warnings: string[];
  /** The text as it stands: the frozen document once issued, otherwise the draft filled in. */
  rendered: RenderedContract;
}

type LinkedInvoice = Pick<InvoiceRow, "invoice_number" | "total_cents" | "status">;

function missingMessage(key: string): string {
  return SETTINGS_FIELDS.has(key)
    ? `${contractFieldLabel(key)} is empty. Add it in Contract settings.`
    : `${contractFieldLabel(key)} has no value ([${key}]).`;
}

function partyBlockers(contract: ContractRow): string[] {
  return [
    contract.client_name.trim() ? null : "The contract has no client name.",
    EMAIL.test(contract.client_email.trim()) ? null : "The contract has no usable client email address.",
  ].filter((problem): problem is string => problem !== null);
}

function photographerBlockers(contract: ContractRow, settings: ContractSettings): string[] {
  if (!contract.countersign_required) return [];
  const name = settings.photographer_name.trim();
  return [
    !name ? missingMessage("PHOTOGRAPHER_NAME") : name.length < 2 ? "Photographer name must have at least two characters. Update it in Contract settings." : null,
    settings.photographer_email.trim() ? null : missingMessage("PHOTOGRAPHER_EMAIL"),
  ].filter((problem): problem is string => problem !== null);
}

function invoiceBlockers(contract: ContractRow, invoice: LinkedInvoice | null | undefined): string[] {
  if (!invoice || invoice.status === "void") return [];
  const stated = parseMoneyToCents(contract.variables.TOTAL_FEE ?? "");
  if (stated === null || stated === invoice.total_cents) return [];
  return [`Invoice #${invoice.invoice_number} totals $${(invoice.total_cents / 100).toFixed(2)}, and this contract says ${contract.variables.TOTAL_FEE}. Make them agree, or unlink the invoice.`];
}

function draftWarnings(contract: ContractRow, today: string): string[] {
  const address = (contract.variables.CLIENT_ADDRESS ?? "").trim().toLowerCase();
  const placeholders = Object.entries(contract.variables).filter(([, value]) => /^\s*tbd\s*$/i.test(value)).map(([key]) => contractFieldLabel(key));
  return [
    address && address === contract.client_email.trim().toLowerCase() ? "The client's contact address is their email address. Change it if you have a mailing address for them." : null,
    contract.session_date && contract.session_date < today ? "The session date is in the past." : null,
    placeholders.length ? `Still reads "TBD": ${placeholders.join(", ")}.` : null,
  ].filter((warning): warning is string => warning !== null);
}

/** `today` is the studio's calendar date, YYYY-MM-DD. */
export function checkContract(contract: ContractRow, settings: ContractSettings, today: string, invoice?: LinkedInvoice | null): ContractCheck {
  if (contract.status !== "draft") {
    return { blockers: [], warnings: [], rendered: { text: contract.document_text ?? "", missing: [], unknown: [] } };
  }
  const rendered = renderContractText(contract.body, contractValues(contract, settings, today), CONTRACT_FIELD_KEYS);
  const blockers = [
    ...partyBlockers(contract),
    ...photographerBlockers(contract, settings),
    rendered.text.length < MIN_TEXT_CHARS ? "The contract has no text." : null,
    ...rendered.missing.map(missingMessage),
    ...rendered.unknown.map((key) => `[${key}] is not a field this system fills. Replace it with the words it stands for.`),
    contract.review_reasons.length ? REVIEW_BLOCKER : null,
    contract.sign_by && contract.sign_by < today ? "The sign-by date has already passed." : null,
    ...invoiceBlockers(contract, invoice),
  ].filter((problem): problem is string => problem !== null);
  return { blockers: [...new Set(blockers)], warnings: draftWarnings(contract, today), rendered };
}
