// The contract functions in Postgres raise short codes ("contract_conflict").
// This turns one into the sentence a person reads and the HTTP status a
// route answers with. Contracts and invoices share one error class, so the
// admin route wrapper answers both the same way.

import { InvoiceError, invoiceErrorFrom } from "../invoices/errors";

export { InvoiceError as ContractError };

const MESSAGES: Readonly<Record<string, { status: number; message: string }>> = {
  contract_link_changed: { status: 410, message: "This contract link has expired or been replaced. Ask the photographer for a new link." },
  contract_missing_photographer_name: { status: 400, message: "The photographer needs to add their signature name in Contract settings." },
  contract_not_found: { status: 404, message: "Contract not found." },
  contract_conflict: { status: 409, message: "This contract was changed somewhere else. Reload it before saving again." },
  contract_terms_locked: { status: 409, message: "This contract has been sent, so its terms can no longer be changed. Replace it with a new version instead." },
  contract_void: { status: 409, message: "A void contract cannot be changed." },
  contract_missing_client_name: { status: 400, message: "The contract has no client name." },
  contract_missing_client_email: { status: 400, message: "The contract has no usable client email address." },
  contract_needs_review: { status: 400, message: "Resolve the items marked for review before sending." },
  contract_no_text: { status: 400, message: "The contract has no text." },
  contract_unfilled_fields: { status: 400, message: "The contract still has a field with no value." },
  contract_not_open: { status: 409, message: "This contract is not open for signing." },
  contract_document_changed: { status: 409, message: "This contract is not the version you were shown. Reload the page and read it again." },
  contract_already_signed: { status: 409, message: "This contract has already been signed." },
  contract_expired: { status: 409, message: "The time to sign this contract has passed." },
  contract_not_verified: { status: 403, message: "Your email verification has expired. Request a new code and try again." },
  contract_no_countersignature: { status: 409, message: "This contract does not ask for the photographer's signature." },
  contract_client_first: { status: 409, message: "The client signs first." },
  contract_missing_photographer_email: { status: 400, message: "Add your email in Contract settings before signing." },
  contract_bad_role: { status: 400, message: "The signature request was not understood." },
  contract_draft_not_voidable: { status: 409, message: "A draft has not been sent. Delete it instead." },
  contract_void_needs_reason: { status: 400, message: "Say why the contract is being voided." },
  contract_issued_cannot_be_deleted: { status: 409, message: "Void this contract before deleting it." },
  contract_not_completed: { status: 409, message: "This contract is not fully signed yet." },
};

/** The error for a database error, or null when it is not one of the contract codes. */
export function contractErrorFrom(error: { message?: string } | null | undefined): InvoiceError | null {
  if (error?.message === "booking_managed") return invoiceErrorFrom(error);
  // Whole codes only: "contract_void" must not answer for "contract_void_needs_reason".
  const raised = new Set((error?.message ?? "").match(/\bcontract_[a-z_]+\b/g) ?? []);
  const code = Object.keys(MESSAGES).find((key) => raised.has(key));
  if (code) return new InvoiceError(code, MESSAGES[code].status, MESSAGES[code].message);
  // The practice rules are shared with invoices and worded once, there.
  const shared = /\bpractice_[a-z_]+\b/.test(error?.message ?? "") ? invoiceErrorFrom(error) : null;
  return shared?.code.startsWith("practice_") ? shared : null;
}

/** Throws the readable error for a failed contract call; anything unrecognised is logged and reported plainly. */
export function throwContractError(context: string, error: { message?: string; code?: string }): never {
  const known = contractErrorFrom(error);
  if (known) throw known;
  console.error(`[contracts] ${context} failed:`, error.code ?? "", error.message ?? "");
  throw new InvoiceError("contract_failed", 500, "The contract could not be saved. Nothing was changed.");
}
