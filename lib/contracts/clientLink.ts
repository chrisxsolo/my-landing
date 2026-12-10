// Server-only: the private link to a contract, and what a link is allowed to
// open. A client never needs an account; holding the link opens the contract
// to read, and signing it additionally needs a code sent to their email.

import type { SupabaseClient } from "@supabase/supabase-js";
import { documentIdFromToken, mintDocumentToken, verifyDocumentToken } from "../invoices/accessToken";
import { CLIENT_CONTRACT_PATH } from "./constants";
import { loadContractRecord } from "./store";
import type { ContractRecord, ContractRow } from "./types";

const SITE_URL = "https://www.soloxsnaps.com";

/**
 * Who is asking for a contract. `rehearse` is what the link asked for, never
 * permission: see resolveContractLink for the only case it is honoured in.
 */
export interface ContractViewer {
  /** The request carries the photographer's admin session. */
  photographer: boolean;
  /** The request asked to practise as the client. */
  rehearse: boolean;
}

export type ContractLinkResult =
  | {
      access: "granted";
      record: ContractRecord;
      /** The photographer looking: nothing is counted, and no client step is allowed. */
      preview: boolean;
      /** The photographer practising as the client of a practice contract. */
      rehearsal: boolean;
      /** The photographer could practise as the client of this contract. */
      canRehearse: boolean;
    }
  /** A genuine link that no longer opens: say so plainly, with nothing about the contract. */
  | { access: "expired"; rehearsal: boolean }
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
 *
 * The signed-in photographer sees an issued contract as a preview and can
 * take no client step on it. The one exception is a practice contract, which
 * the database marks and nothing in a request can: there, asking to rehearse
 * makes them its client for that request, link expiry included.
 */
export async function resolveContractLink(db: SupabaseClient, token: string, viewer: ContractViewer, now: Date = new Date()): Promise<ContractLinkResult> {
  const id = documentIdFromToken(token);
  if (!id) return { access: "denied" };
  const record = await loadContractRecord(db, id);
  if (!record || !verifyDocumentToken("contract", token, record.contract.id, record.contract.link_version)) return { access: "denied" };
  const { contract } = record;
  if (contract.status === "draft") {
    return viewer.photographer ? { access: "granted", record, preview: true, rehearsal: false, canRehearse: false } : { access: "denied" };
  }
  const canRehearse = viewer.photographer && contract.is_practice === true;
  const rehearsal = canRehearse && viewer.rehearse;
  const preview = viewer.photographer && !rehearsal;
  const expiry = contract.link_expires_at;
  if (!preview && expiry && new Date(expiry).getTime() < now.getTime()) return { access: "expired", rehearsal };
  return { access: "granted", record, preview, rehearsal, canRehearse };
}
