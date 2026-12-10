// Server-only: what the contract routes share. The admin wrapper, body
// parsing and error answers are the invoice ones, since both use one error
// class; this adds the contract lookup and the evidence a signature records.

import type { SupabaseClient } from "@supabase/supabase-js";
import { clientAddress } from "../invoices/publicAccess";
import { rateLimit } from "../rateLimit";
import { ContractError } from "./errors";
import type { SigningEvidence } from "./signing";
import { loadContractRecord } from "./store";
import type { ContractRecord } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WINDOW_MS = 60_000;
const READS_PER_MINUTE = 40;
/** Asking for a code, checking one and signing are each far rarer than reading. */
const ACTIONS_PER_MINUTE = 10;

interface HeaderReader { get(name: string): string | null }

export const isUuid = (value: string): boolean => UUID.test(value);

export async function requireContractRecord(db: SupabaseClient, id: string): Promise<ContractRecord> {
  const record = UUID.test(id) ? await loadContractRecord(db, id) : null;
  if (!record) throw new ContractError("contract_not_found", 404, "Contract not found.");
  return record;
}

/** False once one address has asked for contract links too often; the caller answers as if the link did not exist. */
export function allowContractLinkRequest(headers: HeaderReader): boolean {
  return rateLimit(`contract-link:${clientAddress(headers)}`, READS_PER_MINUTE, WINDOW_MS).ok;
}

/** A tighter limit for the steps that send a code, check one, or sign. */
export function allowContractAction(headers: HeaderReader, action: string): boolean {
  return rateLimit(`contract-${action}:${clientAddress(headers)}`, ACTIONS_PER_MINUTE, WINDOW_MS).ok;
}

/** The address and browser a signature is recorded with. Both are disclosed to the signer before they sign. */
export function signingEvidence(headers: HeaderReader): SigningEvidence {
  return { ip: clientAddress(headers), userAgent: (headers.get("user-agent") ?? "").slice(0, 400) };
}
