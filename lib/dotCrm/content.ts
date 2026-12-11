import { blankInvoice } from "@/lib/invoices/fromDraft";
import { formatCents } from "@/lib/invoices/money";
import { formatLongDate } from "@/lib/invoices/document";
import { templateFields } from "@/lib/contracts/create";
import { contractValues, CONTRACT_FIELD_KEYS } from "@/lib/contracts/variables";
import { renderContractText } from "@/lib/contracts/template";
import type { ContractFieldsInput, ContractSettings, ContractTemplateRow } from "@/lib/contracts/types";
import type { ConfirmedBooking } from "./schema";
import type { CrmBooking } from "./read";

const REVIEW_REASON = "Prepared by Dot from supplied confirmed details. Review the invoice and contract before issuing.";
function contractVariables(input: ConfirmedBooking) {
  const retainer = input.schedule.find((payment) => payment.kind === "retainer");
  const balance = input.schedule.find((payment) => payment.kind === "balance");
  const travel = input.items.filter((item) => item.kind === "travel").reduce((sum, item) => sum + item.quantity * item.unit_cents, 0);
  return {
    CLIENT_ADDRESS: input.client_address, SESSION_TYPE: input.service_label,
    SESSION_DATE: formatLongDate(input.session_date), SESSION_TIME: `${input.session_time} (${input.timezone})`,
    SESSION_DURATION: `${input.duration_minutes} minutes`, SESSION_LOCATION: input.location, CITY: input.city, COUNTY: input.county,
    DESCRIPTION_OF_SERVICES: input.services_description, DELIVERY_TIMELINE: input.delivery_timeline,
    ADD_ONS: input.items.filter((item) => item.kind === "add_on").map((item) => `${item.name} × ${item.quantity}`).join("\n") || "None",
    TOTAL_FEE: formatCents(input.agreed_total_cents), TRAVEL_FEE: formatCents(travel),
    RETAINER: formatCents(retainer?.amount_cents ?? 0), RETAINER_DUE_DATE: formatLongDate(retainer?.due_date ?? null),
    REMAINING: formatCents(balance?.amount_cents ?? 0), FINAL_DATE: formatLongDate(balance?.due_date ?? retainer?.due_date ?? null),
  };
}
export function buildCrmDrafts(input: ConfirmedBooking, inquiry: CrmBooking, template: ContractTemplateRow, settings: ContractSettings, today: string) {
  const base = blankInvoice(today, input.tax_rate_bps);
  const variables = contractVariables(input);
  const contract: ContractFieldsInput = { ...templateFields(template), inquiry_id: inquiry.id, invoice_id: null,
    client_name: inquiry.name.trim(), client_email: input.client_email, service_key: input.service_key, service_label: input.service_label,
    session_date: input.session_date, variables, sign_by: input.sign_by, review_reasons: [REVIEW_REASON] };
  const rendered = renderContractText(contract.body, contractValues({ ...contract, contract_number: 0 }, settings, today), CONTRACT_FIELD_KEYS);
  const missing = [...rendered.missing, ...rendered.unknown];
  const invoice = { fields: { ...base.fields, inquiry_id: inquiry.id, client_name: contract.client_name, client_email: input.client_email, client_phone: inquiry.phone ?? "",
    service_key: input.service_key, service_label: input.service_label, session_date: input.session_date, session_time: variables.SESSION_TIME,
    location: input.location, city: input.city, county: input.county, due_date: input.schedule[input.schedule.length - 1].due_date,
    review_reasons: [REVIEW_REASON], internal_notes: `Dot confirmation source: ${input.confirmation_source}` }, items: input.items, schedule: input.schedule };
  return { invoice, contract, missing_contract_fields: missing };
}
