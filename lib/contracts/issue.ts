// Server-only: sending a draft contract out. The text the client will read
// is rendered here, checked, and frozen by the database together with its
// SHA-256. Nothing is emailed by issuing.

import type { SupabaseClient } from "@supabase/supabase-js";
import { loadInvoiceSettings } from "../invoices/settings";
import { INVOICES_TABLE } from "../invoices/constants";
import type { InvoiceRow } from "../invoices/types";
import { checkContract, type ContractCheck } from "./checks";
import type { ContractBranding } from "./document";
import { ContractError } from "./errors";
import { sha256Hex } from "./integrity";
import { issueContract } from "./store";
import type { ContractRecord, ContractRow, ContractSettings } from "./types";

type LinkedInvoice = Pick<InvoiceRow, "id" | "invoice_number" | "total_cents" | "status">;

/** The invoice a contract is linked to, as far as the checks need it. A failed read is treated as no invoice. */
export async function linkedInvoice(db: SupabaseClient, contract: Pick<ContractRow, "invoice_id">): Promise<LinkedInvoice | null> {
  if (!contract.invoice_id) return null;
  const { data, error } = await db.from(INVOICES_TABLE).select("id,invoice_number,total_cents,status").is("deleted_at", null).eq("id", contract.invoice_id).maybeSingle<LinkedInvoice>();
  if (error) console.error("[contracts] linked invoice lookup failed:", error.message);
  return data ?? null;
}

/** The studio's name and contact address, shared with invoices so both documents carry one identity. */
export async function loadBranding(db: SupabaseClient): Promise<ContractBranding> {
  const settings = await loadInvoiceSettings(db);
  return { name: settings.business_name, contactEmail: settings.contact_email, bannerImageUrl: settings.banner_image_url };
}

export async function checkOfContract(db: SupabaseClient, record: ContractRecord, settings: ContractSettings, today: string): Promise<ContractCheck> {
  return checkContract(record.contract, settings, today, await linkedInvoice(db, record.contract));
}

/**
 * Issues a draft. Refused while anything blocks it. The hash the database
 * computed for the frozen text must equal the one computed here from the
 * same text, or the issue is reported as failed.
 */
export async function issueDraftContract(db: SupabaseClient, record: ContractRecord, settings: ContractSettings, today: string): Promise<{ already_issued: boolean }> {
  if (record.contract.status !== "draft") return { already_issued: true };
  const check = await checkOfContract(db, record, settings, today);
  if (check.blockers.length) throw new ContractError("contract_blocked", 400, check.blockers[0]);
  const issued = await issueContract(db, record.contract.id, record.contract.revision, check.rendered.text);
  if (!issued.already_issued && issued.document_sha256 !== sha256Hex(check.rendered.text)) {
    console.error("[contracts] issued text hash mismatch for contract", record.contract.contract_number);
    throw new ContractError("contract_integrity", 500, "The contract was sent but its fingerprint could not be confirmed. Void it and send a new one.");
  }
  return { already_issued: issued.already_issued };
}
