// The shapes native contracts travel in: what the editor saves, what a
// signer submits, and what the database returns. Request bodies are checked
// against the schemas here before anything reaches Postgres.

import { z } from "zod";
import {
  CONTRACT_EMAIL_KINDS, MAX_CONTRACT_BODY_CHARS, MAX_VARIABLE_CHARS, SIGNATURE_METHODS,
  type ContractStoredStatus, type SignatureMethod, type SignerRole,
} from "./constants";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Dates are YYYY-MM-DD.");
const line = (max: number) => z.string().trim().max(max);
const fieldKey = z.string().regex(/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/).max(60);
const PNG_DATA_URL = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;

export const contractFieldsSchema = z.object({
  inquiry_id: z.number().int().positive().nullable(),
  invoice_id: z.string().uuid().nullable(),
  template_id: z.string().uuid().nullable(),
  template_version: z.number().int().positive().nullable(),
  title: line(200),
  client_name: line(200),
  client_email: line(320),
  service_key: line(60),
  service_label: line(120),
  session_date: isoDate.nullable(),
  /** Field values by marker name, each as the text the contract will show. */
  variables: z.record(fieldKey, z.string().max(MAX_VARIABLE_CHARS)),
  body: z.string().max(MAX_CONTRACT_BODY_CHARS),
  countersign_required: z.boolean(),
  review_reasons: z.array(z.string().min(1).max(600)).max(30),
  sign_by: isoDate.nullable(),
});
export type ContractFieldsInput = z.infer<typeof contractFieldsSchema>;

export const contractSaveSchema = z.object({
  expected_revision: z.number().int().min(1),
  fields: contractFieldsSchema,
});

export const contractTemplateSchema = z.object({
  name: line(160).min(1, "The template needs a name."),
  service_keys: z.array(line(60).min(1)).max(20),
  body: z.string().min(1, "The template has no text.").max(MAX_CONTRACT_BODY_CHARS),
  countersign_required: z.boolean(),
});
export type ContractTemplateInput = z.infer<typeof contractTemplateSchema>;

export const contractSettingsSchema = z.object({
  photographer_name: line(200),
  photographer_email: line(320),
  confirmation_emails_enabled: z.boolean(),
  reminders_enabled: z.boolean(),
  sign_within_days: z.number().int().min(0).max(365),
});
export type ContractSettings = z.infer<typeof contractSettingsSchema>;

const signatureMark = {
  signer_name: line(200).min(2, "Enter your full legal name."),
  method: z.enum(SIGNATURE_METHODS),
  signature_text: line(200).default(""),
  signature_png: z.string().regex(PNG_DATA_URL, "The drawn signature could not be read.").max(380_000).nullable().default(null),
  /** The fingerprint of the text the signer was shown; a signature for any other text is refused. */
  document_sha256: z.string().regex(/^[0-9a-f]{64}$/),
};

const hasMark = (mark: { method: SignatureMethod; signature_text: string; signature_png: string | null }) =>
  mark.method === "typed" ? mark.signature_text.trim().length >= 2 : Boolean(mark.signature_png);

export const clientSignSchema = z.object({
  ...signatureMark,
  grant: z.string().min(20).max(120),
  consent: z.literal(true, "Agree to electronic records and signatures to continue."),
  intent: z.literal(true, "Confirm that you intend to sign."),
}).refine(hasMark, { message: "Type or draw your signature." });
export type ClientSignInput = z.infer<typeof clientSignSchema>;

/** A private contract link is the authority; no email challenge is required. */
export const directClientSignSchema = z.object({
  ...signatureMark,
  consent: z.literal(true, "Agree to electronic records and signatures to continue."),
  intent: z.literal(true, "Confirm that you intend to sign."),
}).refine(hasMark, { message: "Type or draw your signature." });
export type DirectClientSignInput = z.infer<typeof directClientSignSchema>;

export const countersignSchema = z.object({
  ...signatureMark,
  intent: z.literal(true, "Confirm that you are signing."),
}).refine(hasMark, { message: "Type or draw your signature." });
export type CountersignInput = z.infer<typeof countersignSchema>;

export const contractEmailSchema = z.object({
  kind: z.enum(CONTRACT_EMAIL_KINDS),
  idempotency_key: z.string().uuid(),
  subject: line(200).min(1, "The email needs a subject."),
  message: z.string().trim().min(1, "The email needs a message.").max(4000),
  confirm_resend: z.boolean().default(false),
});

export interface ContractRow extends Omit<ContractFieldsInput, "review_reasons" | "variables"> {
  id: string;
  contract_number: number;
  /** Set by the database when the contract is created, never afterwards. A practice contract only ever goes to the photographer. */
  is_practice: boolean;
  status: ContractStoredStatus;
  variables: Record<string, string>;
  review_reasons: string[];
  document_text: string | null;
  document_sha256: string | null;
  link_version: number;
  link_expires_at: string | null;
  sent_at: string | null;
  first_viewed_at: string | null;
  last_viewed_at: string | null;
  view_count: number;
  client_signed_at: string | null;
  photographer_signed_at: string | null;
  completed_at: string | null;
  declined_at: string | null;
  decline_reason: string | null;
  voided_at: string | null;
  void_reason: string | null;
  supersedes_id: string | null;
  superseded_by_id: string | null;
  final_pdf_path: string | null;
  final_pdf_sha256: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
}

export interface ContractSignatureRow {
  id: string;
  contract_id: string;
  role: SignerRole;
  signer_name: string;
  signer_email: string;
  method: SignatureMethod;
  signature_text: string;
  signature_png: string | null;
  document_sha256: string;
  consent_version: string;
  consent_text: string;
  intent_text: string;
  ip_address: string;
  user_agent: string;
  signed_at: string;
}

export interface ContractEventRow { id: number; contract_id: string; kind: string; actor: string; detail: Record<string, unknown>; created_at: string }

export interface ContractEmailRow {
  id: string;
  contract_id: string;
  kind: string;
  idempotency_key: string;
  to_email: string;
  subject: string;
  status: "sending" | "sent" | "failed";
  error: string | null;
  created_at: string;
  sent_at: string | null;
}

export interface ContractTemplateRow extends ContractTemplateInput {
  id: string;
  version: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContractTemplateVersionRow extends ContractTemplateInput { template_id: string; version: number; saved_at: string }

/** One contract with its signatures. */
export interface ContractRecord {
  contract: ContractRow;
  signatures: ContractSignatureRow[];
}
