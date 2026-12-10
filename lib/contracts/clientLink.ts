// Server-only: the private link to a contract, and what a link is allowed to
// open. A client never needs an account; holding the link opens the contract
// to read, and signing it additionally needs a code sent to their email.

import type { SupabaseClient } from "@supabase/supabase-js";
import { documentIdFromToken, mintDocumentToken, verifyDocumentToken } from "../invoices/accessToken";
import { CLIENT_CONTRACT_PATH } from "./constants";
import { loadContractRecord } from "./store";
import type { ContractRecord, ContractRow } from "./types";

const SITE_URL = "https://www.soloxsnaps.com";

export type ContractLinkResult =
  | { access: "granted"; record: ContractRecord; preview: boolean }
  /** A genuine link that no longer opens: say so plainly, with nothing about the contract. */
  | { access: "expired" }
  | { access: "denied" };

export function contractLinkPath(contract: Pick<ContractRow, "id" | "link_version">): string {
  return `${CLIENT_CONTRACT_PATH}/${mintDocumentToken("contract", contract.id, contract.link_version)}`;
}

/** The address a client opens. `origin` is the request's own origin in development and previews. */
export function contractLinkUrl(contract: Pick<ContractRow, "id" | "link_version">, origin: string = SITE_URL): string {
  return `${origin.replace(/\/$/, "")}${contractLinkPath(contract)}`;
}

/**
 * Opens a contract from its link. A token that is malformed, signed for
 * another document or signed for a replaced link is "denied" and looks the
 * same as a contract that does not exist. A draft opens only for the
 * signed-in photographer, as a preview. A void, declined or superseded
 * contract still opens, and says what it is.
 */
export async function resolveContractLink(db: SupabaseClient, token: string, isAdmin: boolean, now: Date = new Date()): Promise<ContractLinkResult> {
  const id = documentIdFromToken(token);
  if (!id) return { access: "denied" };
  const record = await loadContractRecord(db, id);
  if (!record || !verifyDocumentToken("contract", token, record.contract.id, record.contract.link_version)) return { access: "denied" };
  if (record.contract.status === "draft") return isAdmin ? { access: "granted", record, preview: true } : { access: "denied" };
  const expiry = record.contract.link_expires_at;
  if (!isAdmin && expiry && new Date(expiry).getTime() < now.getTime()) return { access: "expired" };
  return { access: "granted", record, preview: isAdmin };
}
