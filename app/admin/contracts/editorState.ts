// The contract editor's form as plain data and pure functions: the part of a
// stored contract a draft can change, and which of its fields get an input.
// No React here.

import type { ContractFieldsInput, ContractRow } from "@/lib/contracts/types";
import type { ContractFieldDef } from "@/lib/contracts/variables";

export type ContractForm = ContractFieldsInput;

const FORM_KEYS = [
  "inquiry_id", "invoice_id", "template_id", "template_version", "title", "client_name", "client_email", "service_key", "service_label",
  "session_date", "variables", "body", "countersign_required", "review_reasons", "sign_by",
] as const satisfies readonly (keyof ContractFieldsInput)[];

/** The editable part of a stored contract. */
export function formFromContract(contract: ContractRow): ContractForm {
  return Object.fromEntries(FORM_KEYS.map((key) => [key, contract[key]])) as ContractForm;
}

export function formsDiffer(a: ContractForm, b: ContractForm): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}

/** The form with one field's value replaced. */
export function withVariable(form: ContractForm, key: string, value: string): ContractForm {
  return { ...form, variables: { ...form.variables, [key]: value } };
}

const EFFECTIVE_DATE = "EFFECTIVE_DATE";

/**
 * The fields typed on each contract: what a booking supplies, and the
 * effective date. The parties come from the contract's own client inputs and
 * from Contract settings, and the number is assigned, so none of those is here.
 */
export function editableFields(fields: readonly ContractFieldDef[]): ContractFieldDef[] {
  return fields.filter((field) => field.source === "booking" || field.key === EFFECTIVE_DATE);
}
