// What the admin screens show for a contract: one summary per row of the
// dashboard, and the full detail for the editor. Pure.

import type { InvoiceRow } from "../invoices/types";
import { checkContract } from "./checks";
import { AWAITING_SIGNATURE_STATUSES, type ContractDisplayStatus } from "./constants";
import { awaitingCountersignature, contractDisplayStatus } from "./status";
import type { ContractRecord, ContractRow, ContractSettings, ContractSignatureRow } from "./types";
import { CONTRACT_FIELDS, type ContractFieldDef } from "./variables";

type LinkedInvoice = Pick<InvoiceRow, "id" | "invoice_number" | "total_cents" | "status">;

export interface ContractSummary {
  id: string;
  contract_number: number;
  /** A practice contract: listed under Practice only, and left out of every count. */
  practice: boolean;
  client_name: string;
  client_email: string;
  service_label: string;
  inquiry_id: number | null;
  invoice_id: string | null;
  invoice_number: number | null;
  status: ContractDisplayStatus;
  created_at: string;
  sent_at: string | null;
  signed_at: string | null;
  /** True when the photographer's signature is the one thing missing. */
  needs_countersignature: boolean;
  supersedes_id: string | null;
  superseded_by_id: string | null;
}

export interface ContractMetrics { drafts: number; awaiting: number; needsCountersignature: number; signed: number }

export interface ContractDetail {
  contract: ContractRow;
  /** Signatures with their images left out; the PDF and the client page carry those. */
  signatures: ContractSignatureRow[];
  summary: ContractSummary;
  blockers: string[];
  warnings: string[];
  /** The text as it stands: the frozen document once issued, otherwise the draft filled in. */
  text: string;
  fields: readonly ContractFieldDef[];
  invoice: LinkedInvoice | null;
}

export function summarizeContract({ contract }: ContractRecord, today: string, invoiceNumbers: ReadonlyMap<string, number> = new Map()): ContractSummary {
  return {
    id: contract.id,
    contract_number: contract.contract_number,
    practice: contract.is_practice === true,
    client_name: contract.client_name,
    client_email: contract.client_email,
    service_label: contract.service_label,
    inquiry_id: contract.inquiry_id,
    invoice_id: contract.invoice_id,
    invoice_number: contract.invoice_id ? invoiceNumbers.get(contract.invoice_id) ?? null : null,
    status: contractDisplayStatus(contract, today),
    created_at: contract.created_at,
    sent_at: contract.sent_at,
    signed_at: contract.completed_at ?? contract.client_signed_at,
    needs_countersignature: awaitingCountersignature(contract),
    supersedes_id: contract.supersedes_id,
    superseded_by_id: contract.superseded_by_id,
  };
}

export function contractMetrics(all: readonly ContractSummary[]): ContractMetrics {
  const summaries = all.filter((summary) => !summary.practice);
  return {
    drafts: summaries.filter((summary) => summary.status === "draft").length,
    awaiting: summaries.filter((summary) => AWAITING_SIGNATURE_STATUSES.includes(summary.status)).length,
    needsCountersignature: summaries.filter((summary) => summary.needs_countersignature).length,
    signed: summaries.filter((summary) => summary.status === "signed").length,
  };
}

/** `today` is the studio's calendar date, YYYY-MM-DD. */
export function contractDetail(record: ContractRecord, settings: ContractSettings, today: string, invoice: LinkedInvoice | null): ContractDetail {
  const check = checkContract(record.contract, settings, today, invoice);
  const numbers = new Map(invoice ? [[invoice.id, invoice.invoice_number]] : []);
  return {
    contract: record.contract,
    signatures: record.signatures.map((signature) => ({ ...signature, signature_png: null })),
    summary: summarizeContract(record, today, numbers),
    blockers: check.blockers,
    warnings: check.warnings,
    text: check.rendered.text,
    fields: CONTRACT_FIELDS,
    invoice,
  };
}
