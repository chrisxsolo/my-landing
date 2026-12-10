// Shared by the contract database tests: one synthetic client, one studio,
// and the short steps (draft, issue, verify, sign) the tests are built from.

import { service } from "./helpers";
import { todayInClientSessionTimeZone } from "@/lib/clientSessions";
import type { ContractViewer } from "@/lib/contracts/clientLink";
import { CONTRACT_VERIFICATIONS_TABLE } from "@/lib/contracts/constants";
import { ContractError } from "@/lib/contracts/errors";
import { signingCodeHash } from "@/lib/contracts/integrity";
import { issueDraftContract } from "@/lib/contracts/issue";
import { countersignContract, signAsClient } from "@/lib/contracts/signing";
import { STARTER_TEMPLATE_BODY, STARTER_TEMPLATE_NAME } from "@/lib/contracts/starterTemplate";
import { loadContractRecord, saveContract } from "@/lib/contracts/store";
import type { ClientSignInput, ContractFieldsInput, ContractRecord, ContractSettings } from "@/lib/contracts/types";
import { confirmVerification } from "@/lib/contracts/verification";

export const TODAY = todayInClientSessionTimeZone();
export const BUSINESS = "SoloXSnaps";
/** Someone holding only the link, and the signed-in photographer looking at it. */
export const CLIENT: ContractViewer = { photographer: false, rehearse: false };
export const PHOTOGRAPHER: ContractViewer = { photographer: true, rehearse: false };
export const EVIDENCE = { ip: "203.0.113.7", userAgent: "IntegrationTest/1.0" };
export const STUDIO: ContractSettings = { photographer_name: "Synthetic Photographer", photographer_email: "studio@example.com", confirmation_emails_enabled: false, reminders_enabled: false, sign_within_days: 0 };
export const VARIABLES = {
  CLIENT_ADDRESS: "12 Test Street, San Jose, CA", SESSION_TYPE: "Graduation", SESSION_DATE: "May 16, 2027", SESSION_TIME: "5:30 PM",
  SESSION_LOCATION: "San José State University", COUNTY: "Santa Clara County", DESCRIPTION_OF_SERVICES: "60-minute portrait session\n40 edited images",
  TOTAL_FEE: "$425.00", RETAINER: "$212.50", FINAL_DATE: "May 16, 2027", REMAINING: "$212.50",
};


export const fields = (over: Partial<ContractFieldsInput> = {}): ContractFieldsInput => ({
  inquiry_id: null, invoice_id: null, template_id: null, template_version: null, title: STARTER_TEMPLATE_NAME, client_name: "Ana Synthetic",
  client_email: "ana@example.com", service_key: "graduation", service_label: "Graduation Session", session_date: "2027-05-16", variables: VARIABLES,
  body: STARTER_TEMPLATE_BODY, countersign_required: true, review_reasons: [], sign_by: null, ...over,
});

export const load = async (id: string) => (await loadContractRecord(service, id)) as ContractRecord;
export const code = (error: unknown) => (error instanceof ContractError ? error.code : `not a ContractError: ${String(error)}`);
export const failure = (work: Promise<unknown>) => work.then(() => "no error", code);

export async function draft(over: Partial<ContractFieldsInput> = {}): Promise<ContractRecord> {
  return load((await saveContract(service, null, 0, fields(over))).id);
}

export async function issued(over: Partial<ContractFieldsInput> = {}): Promise<ContractRecord> {
  const record = await draft(over);
  await issueDraftContract(service, record, STUDIO, TODAY);
  return load(record.contract.id);
}

/** Stands in for the emailed code: a verification row whose code this test knows. */
export async function knownCode(contractId: string, digits = "246810", over: Record<string, unknown> = {}): Promise<string> {
  const row = { contract_id: contractId, email: "ana@example.com", code_hash: signingCodeHash(contractId, digits), expires_at: new Date(Date.now() + 600_000).toISOString(), ...over };
  const { error } = await service.from(CONTRACT_VERIFICATIONS_TABLE).insert(row);
  if (error) throw error;
  return digits;
}

export async function grantFor(record: ContractRecord): Promise<string> {
  return (await confirmVerification(service, record, await knownCode(record.contract.id), TODAY)).grant;
}

export const signature = (record: ContractRecord, grant: string, over: Partial<ClientSignInput> = {}): ClientSignInput => ({
  signer_name: "Ana Synthetic", method: "typed", signature_text: "Ana Synthetic", signature_png: null,
  document_sha256: record.contract.document_sha256 as string, grant, consent: true, intent: true, ...over,
});
export const context = { db: service, today: TODAY, businessName: BUSINESS };
export const clientSigns = async (record: ContractRecord) => signAsClient(context, record, signature(record, await grantFor(record)), EVIDENCE);
export const countersign = (record: ContractRecord) => countersignContract(context, record, STUDIO, {
  signer_name: "Synthetic Photographer", method: "typed", signature_text: "Synthetic Photographer", signature_png: null,
  document_sha256: record.contract.document_sha256 as string, intent: true,
}, EVIDENCE);
