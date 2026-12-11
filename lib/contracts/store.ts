// Server-only: every read and write of native contracts. Routes and pages go
// through here; nothing else names the contract tables or functions.

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CONTRACTS_TABLE, CONTRACT_EMAILS_TABLE, CONTRACT_EVENTS_TABLE, CONTRACT_SIGNATURES_TABLE, DEFAULT_CONTRACT_LINK_DAYS, type SignerRole,
} from "./constants";
import { throwContractError } from "./errors";
import type { ContractEmailRow, ContractEventRow, ContractFieldsInput, ContractRecord, ContractRow, ContractSignatureRow } from "./types";

const ADMIN_ACTOR = "admin";
const MAX_CONTRACTS = 1000;
/** One client never has more live documents than this; a bound, not a page size. */
const MAX_CLIENT_DOCUMENTS = 25;
/** A list never carries the drawn signature images. */
const SIGNATURE_SUMMARY = "id,contract_id,role,signer_name,signer_email,method,signature_text,document_sha256,consent_version,consent_text,intent_text,ip_address,user_agent,signed_at";

export interface SavedContract { id: string; contract_number: number; revision: number }
export interface SignedContract { id: string; completed: boolean }

export interface SignatureInput {
  role: SignerRole;
  signerName: string;
  method: string;
  signatureText: string;
  signaturePng: string | null;
  documentSha256: string;
  consentVersion: string;
  consentText: string;
  intentText: string;
  grantHash: string | null;
  signerEmail: string | null;
  ip: string;
  userAgent: string;
}

async function signaturesFor(db: SupabaseClient, ids: readonly string[], columns: string): Promise<Map<string, ContractSignatureRow[]>> {
  const { data, error } = await db.from(CONTRACT_SIGNATURES_TABLE).select(columns).in("contract_id", ids).order("signed_at");
  if (error) throwContractError("load signatures", error);
  const groups = new Map<string, ContractSignatureRow[]>();
  for (const row of (data ?? []) as unknown as ContractSignatureRow[]) {
    groups.set(row.contract_id, [...(groups.get(row.contract_id) ?? []), { ...row, signature_png: row.signature_png ?? null }]);
  }
  return groups;
}

export async function loadContractRecord(db: SupabaseClient, id: string): Promise<ContractRecord | null> {
  const { data, error } = await db.from(CONTRACTS_TABLE).select("*").is("deleted_at", null).eq("id", id).maybeSingle<ContractRow>();
  if (error) throwContractError("load contract", error);
  if (!data) return null;
  return { contract: data, signatures: (await signaturesFor(db, [id], "*")).get(id) ?? [] };
}

async function toRecords(db: SupabaseClient, contracts: readonly ContractRow[]): Promise<ContractRecord[]> {
  if (!contracts.length) return [];
  const signatures = await signaturesFor(db, contracts.map((contract) => contract.id), SIGNATURE_SUMMARY);
  return contracts.map((contract) => ({ contract, signatures: signatures.get(contract.id) ?? [] }));
}

/** Every contract, newest first, real ones ahead of practice so a rehearsal can never push a real contract out of the read. */
export async function listContractRecords(db: SupabaseClient): Promise<ContractRecord[]> {
  const { data, error } = await db.from(CONTRACTS_TABLE).select("*").is("deleted_at", null).order("is_practice", { ascending: true }).order("created_at", { ascending: false }).limit(MAX_CONTRACTS);
  if (error) throwContractError("list contracts", error);
  return toRecords(db, (data ?? []) as ContractRow[]);
}

export async function listContractsForInquiry(db: SupabaseClient, inquiryId: number): Promise<ContractRecord[]> {
  const { data, error } = await db.from(CONTRACTS_TABLE).select("*").is("deleted_at", null).eq("inquiry_id", inquiryId).order("created_at", { ascending: false });
  if (error) throwContractError("list contracts for booking", error);
  return toRecords(db, (data ?? []) as ContractRow[]);
}

/** The issued, real contracts addressed to one client email that have not been replaced, newest first. `emailPattern` is an escaped ILIKE literal. */
export async function listIssuedContractsForClient(db: SupabaseClient, emailPattern: string): Promise<ContractRow[]> {
  const { data, error } = await db.from(CONTRACTS_TABLE).select("*").is("deleted_at", null).eq("is_practice", false).eq("status", "sent").is("superseded_by_id", null)
    .ilike("client_email", emailPattern).order("created_at", { ascending: false }).limit(MAX_CLIENT_DOCUMENTS);
  if (error) throwContractError("list client contracts", error);
  return (data ?? []) as ContractRow[];
}

/** Creates a draft (id null) or replaces one. `supersedesId` is only read when creating. */
export async function saveContract(db: SupabaseClient, id: string | null, expectedRevision: number, fields: ContractFieldsInput, supersedesId: string | null = null): Promise<SavedContract> {
  const { data, error } = await db.rpc("save_contract", {
    p_id: id, p_expected_revision: expectedRevision, p_fields: { ...fields, supersedes_id: supersedesId }, p_actor: ADMIN_ACTOR,
  });
  if (error) throwContractError("save contract", error);
  return data as SavedContract;
}

/** A new practice contract. The database marks it practice and numbers it from the practice range. */
export async function createPracticeContract(db: SupabaseClient, fields: ContractFieldsInput, supersedesId: string | null = null): Promise<SavedContract> {
  const { data, error } = await db.rpc("create_practice_contract", { p_fields: fields, p_supersedes_id: supersedesId, p_actor: ADMIN_ACTOR });
  if (error) throwContractError("create practice contract", error);
  return data as SavedContract;
}

/** Freezes `documentText` as the contract the client signs. Returns the hash the database computed for it. */
export async function issueContract(db: SupabaseClient, id: string, expectedRevision: number, documentText: string): Promise<{ already_issued: boolean; document_sha256: string }> {
  const { data, error } = await db.rpc("issue_contract", {
    p_id: id, p_expected_revision: expectedRevision, p_document_text: documentText, p_link_days: DEFAULT_CONTRACT_LINK_DAYS, p_actor: ADMIN_ACTOR,
  });
  if (error) throwContractError("issue contract", error);
  return data as { already_issued: boolean; document_sha256: string };
}

export async function signContract(db: SupabaseClient, id: string, input: SignatureInput): Promise<SignedContract> {
  const { data, error } = await db.rpc("sign_contract", {
    p_contract_id: id, p_role: input.role, p_signer_name: input.signerName, p_method: input.method,
    p_signature_text: input.signatureText, p_signature_png: input.signaturePng, p_document_sha256: input.documentSha256,
    p_consent_version: input.consentVersion, p_consent_text: input.consentText, p_intent_text: input.intentText,
    p_grant_hash: input.grantHash, p_signer_email: input.signerEmail, p_ip: input.ip, p_user_agent: input.userAgent,
  });
  if (error) throwContractError("sign contract", error);
  return data as SignedContract;
}

export async function declineContract(db: SupabaseClient, id: string, reason: string, ip: string): Promise<void> {
  const { error } = await db.rpc("decline_contract", { p_id: id, p_reason: reason, p_ip: ip });
  if (error) throwContractError("decline contract", error);
}

export async function voidContract(db: SupabaseClient, id: string, reason: string): Promise<void> {
  const { error } = await db.rpc("void_contract", { p_id: id, p_reason: reason, p_actor: ADMIN_ACTOR });
  if (error) throwContractError("void contract", error);
}

export async function rotateContractLink(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db.rpc("rotate_contract_link", { p_id: id, p_link_days: DEFAULT_CONTRACT_LINK_DAYS, p_actor: ADMIN_ACTOR });
  if (error) throwContractError("replace contract link", error);
}

/** Deletes unsent drafts; removes voided documents while retaining their audit records. */
export async function deleteContractDocument(db: SupabaseClient, id: string): Promise<void> {
  const { error } = await db.rpc("delete_contract_document", { p_id: id });
  if (error) throwContractError("delete contract", error);
}

export async function recordContractView(db: SupabaseClient, id: string, ip: string): Promise<void> {
  const { error } = await db.rpc("record_contract_view", { p_id: id, p_ip: ip });
  if (error) console.error("[contracts] view was not recorded:", error.message);
}

export async function recordFinalPdf(db: SupabaseClient, id: string, path: string, sha256: string): Promise<{ path: string; sha256: string; stored: boolean }> {
  const { data, error } = await db.rpc("set_contract_final_pdf", { p_id: id, p_path: path, p_sha256: sha256 });
  if (error) throwContractError("record the completed PDF", error);
  return data as { path: string; sha256: string; stored: boolean };
}

export async function loadContractEvents(db: SupabaseClient, id: string): Promise<ContractEventRow[]> {
  const { data, error } = await db.from(CONTRACT_EVENTS_TABLE).select("*").eq("contract_id", id).order("id", { ascending: false }).limit(300);
  if (error) throwContractError("load contract history", error);
  return (data ?? []) as ContractEventRow[];
}

export async function loadContractEmails(db: SupabaseClient, id: string): Promise<ContractEmailRow[]> {
  const { data, error } = await db.from(CONTRACT_EMAILS_TABLE).select("*").eq("contract_id", id).order("created_at", { ascending: false }).limit(100);
  if (error) throwContractError("load contract emails", error);
  return (data ?? []) as ContractEmailRow[];
}

/** Adds to the history. A failure is logged, never thrown: the history must not undo the action it describes. */
export async function logContractEvent(db: SupabaseClient, id: string, kind: string, detail: Record<string, unknown> = {}, actor = ADMIN_ACTOR): Promise<void> {
  const { error } = await db.from(CONTRACT_EVENTS_TABLE).insert({ contract_id: id, kind, actor, detail });
  if (error) console.error("[contracts] history entry was not written:", error.message);
}

export async function signContractByLink(db: SupabaseClient, id: string, linkVersion: number, signature: Record<string, unknown>): Promise<SignedContract> {
  const { data, error } = await db.rpc("sign_contract_by_link", { p_contract_id: id, p_link_version: linkVersion, p_signature: signature });
  if (error) throwContractError("sign contract by private link", error);
  return data as SignedContract;
}
