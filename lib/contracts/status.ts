// What a contract's status reads as. The database stores only draft, sent,
// declined and void; everything finer is worked out here from the signing
// times, so two screens can never disagree about it.

import type { ContractDisplayStatus } from "./constants";
import type { ContractRow } from "./types";

type Standing = Pick<ContractRow,
  "status" | "superseded_by_id" | "completed_at" | "client_signed_at" | "sign_by" | "first_viewed_at" | "countersign_required">;

/** `today` is the studio's calendar date, YYYY-MM-DD. */
export function contractDisplayStatus(contract: Standing, today: string): ContractDisplayStatus {
  if (contract.status === "void") return "void";
  if (contract.superseded_by_id) return "superseded";
  if (contract.status === "declined") return "declined";
  if (contract.status === "draft") return "draft";
  if (contract.completed_at) return "signed";
  if (contract.client_signed_at) return "partially_signed";
  if (contract.sign_by && contract.sign_by < today) return "expired";
  return contract.first_viewed_at ? "viewed" : "sent";
}

/** What the client is told. They never see "draft", "sent" or "viewed". */
export type ClientContractStatus = "awaiting_signature" | "signature_received" | "completed" | "declined" | "expired" | "void" | "replaced";

export function clientContractStatus(contract: Standing, today: string): ClientContractStatus {
  const status = contractDisplayStatus(contract, today);
  if (status === "signed") return "completed";
  if (status === "partially_signed") return "signature_received";
  if (status === "superseded") return "replaced";
  if (status === "void" || status === "declined" || status === "expired") return status;
  return "awaiting_signature";
}

/** Whether the client can still sign: issued, unsigned, in date and not replaced. */
export function clientCanSign(contract: Standing, today: string): boolean {
  return clientContractStatus(contract, today) === "awaiting_signature" && contract.status === "sent";
}

/** Whether the photographer's own signature is the one thing missing. */
export function awaitingCountersignature(contract: Standing): boolean {
  return contract.status === "sent" && !contract.superseded_by_id && Boolean(contract.client_signed_at) && !contract.completed_at && contract.countersign_required;
}
