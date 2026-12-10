// Server-only: recording a signature. The text being signed is re-hashed
// here and compared with the frozen fingerprint before anything is written;
// the database then repeats the comparison inside the same transaction that
// stores the signature. Direct-link signing also applies the photographer's
// authorized automatic signature inside that transaction.

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  COUNTERSIGN_INTENT_TEXT, DIRECT_ESIGN_CONSENT_VERSION, ESIGN_CONSENT_VERSION, MAX_SIGNATURE_PNG_BYTES, SIGNING_INTENT_TEXT, esignConsentText,
} from "./constants";
import { ContractError } from "./errors";
import { sha256Hex, signingGrantHash } from "./integrity";
import { awaitingCountersignature, clientCanSign } from "./status";
import { logContractEvent, signContract, signContractByLink, type SignedContract } from "./store";
import type { ClientSignInput, DirectClientSignInput, ContractRecord, ContractSettings, CountersignInput } from "./types";

export interface SigningEvidence { ip: string; userAgent: string }
export interface SigningContext { db: SupabaseClient; today: string; businessName: string }

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** The drawn signature as a PNG data URL, refused unless it really is a small PNG. */
function checkedPng(dataUrl: string | null): string | null {
  if (!dataUrl) return null;
  const bytes = Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ""), "base64");
  if (bytes.length > MAX_SIGNATURE_PNG_BYTES || bytes.length < PNG_MAGIC.length || !bytes.subarray(0, PNG_MAGIC.length).equals(PNG_MAGIC)) {
    throw new ContractError("contract_signature_unreadable", 400, "The drawn signature could not be read. Clear it and draw it again.");
  }
  return dataUrl;
}

/** Refuses to go on unless the frozen text still hashes to its recorded fingerprint, and the signer saw that same text. */
async function requireIntactDocument(db: SupabaseClient, record: ContractRecord, shownSha256: string): Promise<string> {
  const { contract } = record;
  const stored = contract.document_sha256;
  if (!stored || !contract.document_text || sha256Hex(contract.document_text) !== stored) {
    await logContractEvent(db, contract.id, "document_integrity_failed", {}, "system");
    console.error("[contracts] frozen text does not match its fingerprint for contract", contract.contract_number);
    throw new ContractError("contract_integrity", 500, "This contract could not be verified, so it cannot be signed. Contact the photographer.");
  }
  if (shownSha256 !== stored) throw new ContractError("contract_document_changed", 409, "This contract is not the version you were shown. Reload the page and read it again.");
  return stored;
}

/** The client's signature. Needs the grant their emailed code produced; the grant works once. */
export async function signAsClient(context: SigningContext, record: ContractRecord, input: ClientSignInput, evidence: SigningEvidence): Promise<SignedContract> {
  if (!clientCanSign(record.contract, context.today)) throw new ContractError("contract_not_open", 409, "This contract is not open for signing.");
  const documentSha256 = await requireIntactDocument(context.db, record, input.document_sha256);
  return signContract(context.db, record.contract.id, {
    role: "client", signerName: input.signer_name, method: input.method,
    signatureText: input.method === "typed" ? input.signature_text : "", signaturePng: input.method === "drawn" ? checkedPng(input.signature_png) : null,
    documentSha256, consentVersion: ESIGN_CONSENT_VERSION, consentText: esignConsentText(context.businessName).replace("the email address on this contract", "my verified email address"), intentText: SIGNING_INTENT_TEXT,
    grantHash: signingGrantHash(input.grant), signerEmail: null, ip: evidence.ip, userAgent: evidence.userAgent,
  });
}

/** The photographer's own signature, after the client's, when the contract asks for it. */
export async function countersignContract(context: SigningContext, record: ContractRecord, settings: ContractSettings, input: CountersignInput, evidence: SigningEvidence): Promise<SignedContract> {
  if (!awaitingCountersignature(record.contract)) throw new ContractError("contract_not_open", 409, "This contract is not waiting for your signature.");
  if (!settings.photographer_email.trim()) throw new ContractError("contract_missing_photographer_email", 400, "Add your email in Contract settings before signing.");
  const documentSha256 = await requireIntactDocument(context.db, record, input.document_sha256);
  return signContract(context.db, record.contract.id, {
    role: "photographer", signerName: input.signer_name, method: input.method,
    signatureText: input.method === "typed" ? input.signature_text : "", signaturePng: input.method === "drawn" ? checkedPng(input.signature_png) : null,
    documentSha256, consentVersion: ESIGN_CONSENT_VERSION, consentText: esignConsentText(context.businessName), intentText: COUNTERSIGN_INTENT_TEXT,
    grantHash: null, signerEmail: settings.photographer_email.trim(), ip: evidence.ip, userAgent: evidence.userAgent,
  });
}

/** The resolved private link authorizes signing; SQL rechecks its version under lock. */
export async function signViaPrivateLink(context: SigningContext, record: ContractRecord, input: DirectClientSignInput, evidence: SigningEvidence): Promise<SignedContract> {
  if (!clientCanSign(record.contract, context.today)) throw new ContractError("contract_not_open", 409, "This contract is not open for signing.");
  const hash = await requireIntactDocument(context.db, record, input.document_sha256);
  return signContractByLink(context.db, record.contract.id, record.contract.link_version, {
    signer_name: input.signer_name, method: input.method, signature_text: input.method === "typed" ? input.signature_text : "",
    signature_png: input.method === "drawn" ? checkedPng(input.signature_png) : null,
    document_sha256: hash, consent_version: DIRECT_ESIGN_CONSENT_VERSION, consent_text: esignConsentText(context.businessName),
    intent_text: SIGNING_INTENT_TEXT, ip_address: evidence.ip, user_agent: evidence.userAgent,
  });
}
