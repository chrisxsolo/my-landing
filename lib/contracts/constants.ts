// Names and fixed vocabularies for native contracts. One place, so a table
// name or a status is never typed as a bare string elsewhere.

export const CONTRACTS_TABLE = "contracts";
export const CONTRACT_TEMPLATES_TABLE = "contract_templates";
export const CONTRACT_TEMPLATE_VERSIONS_TABLE = "contract_template_versions";
export const CONTRACT_SIGNATURES_TABLE = "contract_signatures";
export const CONTRACT_VERIFICATIONS_TABLE = "contract_verifications";
export const CONTRACT_EVENTS_TABLE = "contract_events";
export const CONTRACT_EMAILS_TABLE = "contract_emails";
export const CONTRACT_SIGNATURE_NOTIFICATIONS_TABLE = "contract_signature_notifications";
export const CONTRACT_SETTINGS_TABLE = "contract_settings";
/** Private storage for completed PDFs; only the server reads or writes it. */
export const CONTRACT_PDF_BUCKET = "contracts";

export const CONTRACT_STORED_STATUSES = ["draft", "sent", "declined", "void"] as const;
export type ContractStoredStatus = (typeof CONTRACT_STORED_STATUSES)[number];

/** What the admin sees: the stored status refined by views, signatures and the signing deadline. */
export const CONTRACT_DISPLAY_STATUSES = ["draft", "sent", "viewed", "partially_signed", "signed", "declined", "expired", "void", "superseded"] as const;
export type ContractDisplayStatus = (typeof CONTRACT_DISPLAY_STATUSES)[number];

export const CONTRACT_STATUS_LABELS: Record<ContractDisplayStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  viewed: "Viewed",
  partially_signed: "Partially signed",
  signed: "Signed",
  declined: "Declined",
  expired: "Expired",
  void: "Void",
  superseded: "Superseded",
};

/** Out with the client and not finished: the "Awaiting signature" filter. */
export const AWAITING_SIGNATURE_STATUSES: readonly ContractDisplayStatus[] = ["sent", "viewed", "partially_signed"];

export const SIGNER_ROLES = ["client", "photographer"] as const;
export type SignerRole = (typeof SIGNER_ROLES)[number];

export const SIGNATURE_METHODS = ["typed", "drawn"] as const;
export type SignatureMethod = (typeof SIGNATURE_METHODS)[number];

export const CONTRACT_EMAIL_KINDS = ["contract", "reminder", "signed", "completed"] as const;
export type ContractEmailKind = (typeof CONTRACT_EMAIL_KINDS)[number];
/** The one email a client triggers themselves: their sign-in code. */
export const CODE_EMAIL_KIND = "code";
/** Studio copies are separate from the client's completed-copy resend history. */
export const STUDIO_COMPLETED_EMAIL_KEY_PREFIX = "auto-studio-completed-";

export const MAX_CONTRACT_BODY_CHARS = 60_000;
export const MAX_VARIABLE_CHARS = 2_000;
export const DEFAULT_CONTRACT_LINK_DAYS = 365;
/** A drawn signature is a small PNG; anything larger is refused. */
export const MAX_SIGNATURE_PNG_BYTES = 200_000;

export const CODE_DIGITS = 6;
export const CODE_MINUTES = 10;
export const CODE_MAX_ATTEMPTS = 5;
export const CODES_PER_HOUR = 5;
export const GRANT_MINUTES = 30;

/** The first segment of every private contract path. */
export const CLIENT_CONTRACT_PATH = "/contract";

/**
 * "Practice as client": what the signed-in photographer adds to a practice
 * contract's link to rehearse signing it. It is only a request. The server
 * honours it for a practice contract and an admin session, and for nothing else.
 */
export const CLIENT_REHEARSAL_PARAM = "practice";
export const CLIENT_REHEARSAL_VALUE = "client";

/** The query a page or request carries while rehearsing, or nothing. */
export const rehearsalQuery = (rehearsing: boolean): string => (rehearsing ? `?${CLIENT_REHEARSAL_PARAM}=${CLIENT_REHEARSAL_VALUE}` : "");

/** True only for the one exact value, given once: a repeated or misspelt parameter asks for nothing. */
export function asksToRehearse(value: string | string[] | null | undefined): boolean {
  const given = value == null ? [] : [value].flat();
  return given.length === 1 && given[0] === CLIENT_REHEARSAL_VALUE;
}

/**
 * The electronic-records disclosure a signer agrees to. Each signature
 * stores the exact text it was shown and this version, so a later change of
 * wording never rewrites what an earlier signer agreed to. Not legal advice:
 * it is flagged for the photographer's own legal review.
 */
export const ESIGN_CONSENT_VERSION = "2026-12-09";
export const DIRECT_ESIGN_CONSENT_VERSION = "2026-12-10-direct-link";

export function esignConsentText(businessName: string): string {
  const studio = businessName.trim() || "the photographer";
  return [
    `I agree to use electronic records and an electronic signature for this agreement with ${studio}. I understand that:`,
    "• My electronic signature has the same effect as my signature on paper.",
    "• I can read, download and print this agreement from this page before and after I sign.",
    `• I can ask ${studio} for a paper copy at no charge by replying to the email that brought me here.`,
    "• I can refuse to sign electronically by closing this page or choosing Decline. Nothing is signed until I press “Sign contract”.",
    "• To open and keep this agreement I need a device with a web browser, an email address, and the ability to view PDF files.",
    `• With my signature, ${studio} records my name, the email address on this contract, the date and time, my IP address and my browser type as evidence that I signed.`,
  ].join("\n");
}

export const SIGNING_INTENT_TEXT = "I have read this agreement and I intend to sign it. I understand that pressing “Sign contract” signs it.";
export const COUNTERSIGN_INTENT_TEXT = "I have read this agreement and I am signing it as the photographer.";
