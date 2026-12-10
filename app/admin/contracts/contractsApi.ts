// Browser-side calls to the admin contract routes. Only a 2xx answer counts
// as success; anything else becomes an InvoiceApiError (contracts and invoices
// share one error class) carrying the sentence the server answered with.

import type { ContractDetail, ContractMetrics, ContractSummary } from "@/lib/contracts/adminView";
import type { ContractEmailKind, SignatureMethod } from "@/lib/contracts/constants";
import type {
  ContractEmailRow, ContractEventRow, ContractFieldsInput, ContractSettings, ContractTemplateInput, ContractTemplateRow, ContractTemplateVersionRow,
} from "@/lib/contracts/types";
import type { ContractFieldDef } from "@/lib/contracts/variables";
import { InvoiceApiError } from "../invoices/invoicesApi";

const BASE = "/api/admin/contracts";
const TEMPLATES = "/api/admin/contract-templates";
const SETTINGS = "/api/admin/contract-settings";

export const CONTRACT_CONFLICT = "contract_conflict";
export const CONTRACT_EXISTS = "contract_exists";
export const TEMPLATE_CONFLICT = "contract_template_conflict";

export interface ContractListResponse { contracts: ContractSummary[]; metrics: ContractMetrics; today: string }
export interface ContractDetailResponse extends ContractDetail {
  events: ContractEventRow[];
  emails: ContractEmailRow[];
  linkPath: string;
  remindersEnabled: boolean;
  photographerName: string;
  today: string;
}
export interface ContractBookingOption {
  id: number; name: string; email: string; sessionType: string; dateInMind: string; createdAt: string;
  contractNumber: number | null; invoiceNumber: number | null;
}
export interface ContractSaveInput { expected_revision: number; fields: ContractFieldsInput }
export interface CountersignRequest {
  signer_name: string; method: SignatureMethod; signature_text: string; signature_png: string | null; document_sha256: string; intent: true;
}
export interface TemplateListResponse { templates: ContractTemplateRow[]; fields: ContractFieldDef[] }
export interface TemplateDetailResponse { template: ContractTemplateRow; versions: ContractTemplateVersionRow[] }

export interface ContractEmailPreview { to: string; subject: string; message: string; html: string; problems: string[]; lastSentAt: string | null }
export type ContractEmailSendResponse = { outcome: "sent" | "already_sent"; to: string } | { outcome: "confirm_resend"; lastSentAt: string; to: string };
export interface ContractEmailSendInput { kind: ContractEmailKind; idempotency_key: string; subject: string; message: string; confirm_resend: boolean }

async function call<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method, cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json: unknown = await response.json().catch(() => null);
  if (response.ok) return json as T;
  const failure = (json ?? {}) as { error?: string; code?: string };
  throw new InvoiceApiError(failure.error ?? "The request failed. Nothing was changed.", response.status, failure.code ?? null, json);
}

const status = <T = { ok: true }>(id: string, body: Record<string, unknown>) => call<T>(`${BASE}/${id}/status`, "POST", body);
const templateAction = <T>(id: string, action: "duplicate" | "archive" | "restore") => call<T>(`${TEMPLATES}/${id}`, "POST", { action });

export const contractsApi = {
  list: () => call<ContractListResponse>(BASE),
  bookings: () => call<{ bookings: ContractBookingOption[] }>(`${BASE}/bookings`),
  create: (inquiryId: number | null, templateId: string | null, allowSecond = false) =>
    call<{ id: string; number: number }>(BASE, "POST", { inquiry_id: inquiryId, template_id: templateId, allow_second: allowSecond }),
  detail: (id: string) => call<ContractDetailResponse>(`${BASE}/${id}`),
  save: (id: string, input: ContractSaveInput) => call<ContractDetailResponse>(`${BASE}/${id}`, "PUT", input),
  refreshFromBooking: (id: string) => call<ContractDetailResponse>(`${BASE}/${id}`, "POST", {}),
  remove: (id: string) => call<{ ok: true }>(`${BASE}/${id}`, "DELETE"),
  /** Freezes the text and makes the client link work. Emails nobody. */
  issue: (id: string) => status(id, { action: "issue" }),
  voidContract: (id: string, reason: string) => status(id, { action: "void", reason }),
  rotateLink: (id: string) => status(id, { action: "rotate_link" }),
  /** Starts the draft that will replace an issued contract; the original is untouched. */
  replace: (id: string) => status<{ ok: true; replacementId: string }>(id, { action: "replace" }),
  countersign: (id: string, input: CountersignRequest) => call<{ ok: true; completed: boolean }>(`${BASE}/${id}/sign`, "POST", input),
  previewEmail: (id: string, kind: ContractEmailKind, edits?: { subject: string; message: string }) =>
    call<ContractEmailPreview>(`${BASE}/${id}/email`, "POST", { action: "preview", kind, ...(edits ?? {}) }),
  /** "This kind of email already went out" comes back as an answer to confirm, not an error. */
  sendEmail: (id: string, input: ContractEmailSendInput) => call<ContractEmailSendResponse>(`${BASE}/${id}/email`, "POST", { action: "send", ...input }),
  pdfUrl: (id: string) => `${BASE}/${id}/pdf`,
  templates: () => call<TemplateListResponse>(TEMPLATES),
  createTemplate: (input: ContractTemplateInput) => call<{ template: ContractTemplateRow }>(TEMPLATES, "POST", input),
  template: (id: string) => call<TemplateDetailResponse>(`${TEMPLATES}/${id}`),
  updateTemplate: (id: string, expectedVersion: number, input: ContractTemplateInput) =>
    call<{ template: ContractTemplateRow }>(`${TEMPLATES}/${id}`, "PUT", { ...input, expected_version: expectedVersion }),
  duplicateTemplate: (id: string) => templateAction<{ template: ContractTemplateRow }>(id, "duplicate"),
  archiveTemplate: (id: string) => templateAction<{ ok: true }>(id, "archive"),
  restoreTemplate: (id: string) => templateAction<{ ok: true }>(id, "restore"),
  settings: () => call<{ settings: ContractSettings }>(SETTINGS),
  saveSettings: (settings: ContractSettings) => call<{ settings: ContractSettings }>(SETTINGS, "PUT", settings),
};

/** True when a failure is the server's answer with this code (e.g. a stale editor). */
export function hasCode(failure: unknown, code: string): boolean {
  return failure instanceof InvoiceApiError && failure.code === code;
}
