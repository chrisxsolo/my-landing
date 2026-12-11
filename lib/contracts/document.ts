// A contract as a client sees it: one shape that the page, the PDF and the
// emails are all drawn from, so none of them can show a different agreement.
// It carries nothing internal: no review notes, no history, no settings.

import { formatLongDate } from "../invoices/document";
import { checkContract } from "./checks";
import type { SignatureMethod, SignerRole } from "./constants";
import { clientContractStatus, type ClientContractStatus } from "./status";
import { contractBlocks, type ContractBlock } from "./template";
import type { ContractRecord, ContractSettings } from "./types";

export interface ContractBranding { name: string; contactEmail: string; bannerImageUrl?: string }

export interface ContractDocumentSignature {
  role: SignerRole;
  name: string;
  email: string;
  method: SignatureMethod;
  text: string;
  /** A PNG data URL when the signature was drawn. */
  png: string | null;
  signedAt: string;
  ipAddress: string;
  userAgent: string;
  consentVersion: string;
}

export interface ContractDocument {
  id: string;
  number: number;
  title: string;
  business: ContractBranding;
  client: { name: string; firstName: string; email: string };
  session: { type: string; date: string; time: string; location: string; package?: string; price?: string };
  text: string;
  blocks: ContractBlock[];
  /** The fingerprint of `text` once the contract is issued; null while it is a draft. */
  sha256: string | null;
  status: ClientContractStatus;
  /** True when the signed-in photographer is looking at it. */
  preview: boolean;
  /** True for a practice contract: a rehearsal, not an agreement with a real client. The contract's own text is untouched. */
  practice: boolean;
  draft: boolean;
  countersignRequired: boolean;
  sentAt: string | null;
  completedAt: string | null;
  signBy: string | null;
  signatures: ContractDocumentSignature[];
}

/** `today` is the studio's calendar date, YYYY-MM-DD. */
export function buildContractDocument(record: ContractRecord, settings: ContractSettings, business: ContractBranding, today: string, preview = false): ContractDocument {
  const { contract } = record;
  const text = checkContract(contract, settings, today).rendered.text;
  const blocks = contractBlocks(text);
  const title = blocks[0]?.kind === "title" ? blocks[0].text : contract.title;
  return {
    id: contract.id,
    number: contract.contract_number,
    title: title || "Photography agreement",
    business,
    client: { name: contract.client_name, firstName: contract.client_name.trim().split(/\s+/)[0] ?? "", email: contract.client_email },
    session: {
      type: contract.variables.SESSION_TYPE || contract.service_label,
      date: contract.variables.SESSION_DATE || formatLongDate(contract.session_date),
      time: contract.variables.SESSION_TIME ?? "",
      location: contract.variables.SESSION_LOCATION ?? "",
      package: contract.variables.DESCRIPTION_OF_SERVICES ?? "",
      price: contract.variables.TOTAL_FEE ?? "",
    },
    text,
    blocks,
    sha256: contract.document_sha256,
    status: clientContractStatus(contract, today),
    preview,
    practice: contract.is_practice === true,
    draft: contract.status === "draft",
    countersignRequired: contract.countersign_required,
    sentAt: contract.sent_at,
    completedAt: contract.completed_at,
    signBy: contract.sign_by,
    signatures: record.signatures.map((signature) => ({
      role: signature.role, name: signature.signer_name, email: signature.signer_email, method: signature.method,
      text: signature.signature_text, png: signature.signature_png, signedAt: signature.signed_at,
      ipAddress: signature.ip_address, userAgent: signature.user_agent, consentVersion: signature.consent_version,
    })),
  };
}

/** "December 9, 2026 at 3:14:05 PM PST": the studio's own time zone, to the second. */
export function formatSignedAt(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles", month: "long", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short",
  }).format(new Date(iso));
}
