// Synthetic contracts for unit tests. No real client appears here.

import { STARTER_TEMPLATE_BODY } from "@/lib/contracts/starterTemplate";
import type { ContractRecord, ContractRow, ContractSettings, ContractSignatureRow } from "@/lib/contracts/types";

export const CONTRACT_ID = "33333333-3333-4333-8333-333333333333";
export const TODAY = "2027-03-10";

export const SETTINGS: ContractSettings = {
  photographer_name: "Synthetic Photographer", photographer_email: "studio@example.com",
  confirmation_emails_enabled: false, reminders_enabled: false, sign_within_days: 0,
};

export const VARIABLES: Record<string, string> = {
  CLIENT_ADDRESS: "12 Test Street, San Jose, CA", SESSION_TYPE: "Graduation", SESSION_DATE: "May 16, 2027", SESSION_TIME: "5:30 PM",
  SESSION_LOCATION: "San José State University", COUNTY: "Santa Clara County",
  DESCRIPTION_OF_SERVICES: "60-minute portrait session\n40 edited images\nOnline gallery", TOTAL_FEE: "$425.00", RETAINER: "$212.50",
  FINAL_DATE: "May 16, 2027", REMAINING: "$212.50",
};

export function contractRow(over: Partial<ContractRow> = {}): ContractRow {
  return {
    id: CONTRACT_ID, contract_number: 3001, is_practice: false, inquiry_id: null, invoice_id: null, template_id: null, template_version: null, status: "draft",
    title: "Portrait Photography Services Agreement", client_name: "Ana Synthetic", client_email: "ana@example.com",
    service_key: "graduation", service_label: "Graduation Session", session_date: "2027-05-16", variables: VARIABLES, body: STARTER_TEMPLATE_BODY,
    countersign_required: true, review_reasons: [], sign_by: null, document_text: null, document_sha256: null, link_version: 1, link_expires_at: null,
    sent_at: null, first_viewed_at: null, last_viewed_at: null, view_count: 0, client_signed_at: null, photographer_signed_at: null, completed_at: null,
    declined_at: null, decline_reason: null, voided_at: null, void_reason: null, supersedes_id: null, superseded_by_id: null,
    final_pdf_path: null, final_pdf_sha256: null, revision: 1, created_at: "2027-03-10T18:00:00Z", updated_at: "2027-03-10T18:00:00Z",
    ...over,
  };
}

export function signatureRow(over: Partial<ContractSignatureRow> = {}): ContractSignatureRow {
  return {
    id: "44444444-4444-4444-8444-444444444444", contract_id: CONTRACT_ID, role: "client", signer_name: "Ana Synthetic", signer_email: "ana@example.com",
    method: "typed", signature_text: "Ana Synthetic", signature_png: null, document_sha256: "a".repeat(64), consent_version: "2026-12-09",
    consent_text: "consent", intent_text: "intent", ip_address: "203.0.113.7", user_agent: "UnitTest/1.0", signed_at: "2027-03-11T19:04:05Z",
    ...over,
  };
}

export const record = (contract: Partial<ContractRow> = {}, signatures: ContractSignatureRow[] = []): ContractRecord => ({ contract: contractRow(contract), signatures });
