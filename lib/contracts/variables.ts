// The fields a contract template can use, and where each one's value comes
// from. A booking's values are read from the same resolved draft and the
// same invoice the client is sent, so the two documents state one agreement.
// Pure: no database, no clock.

import type { InvoiceDraft } from "../invoiceDraft/types";
import { formatLongDate } from "../invoices/document";
import { formatCents } from "../invoices/money";
import type { InvoiceRecord } from "../invoices/types";
import type { ContractServices } from "./serviceDescription";
import type { ContractRow, ContractSettings } from "./types";

export type ContractFieldSource = "contract" | "settings" | "auto" | "booking";

export interface ContractFieldDef {
  key: string;
  label: string;
  source: ContractFieldSource;
  /** Shown under the input in the editor. */
  hint?: string;
  multiline?: boolean;
}

export const CONTRACT_FIELDS: readonly ContractFieldDef[] = [
  { key: "CONTRACT_NUMBER", label: "Contract number", source: "auto" },
  { key: "EFFECTIVE_DATE", label: "Effective date", source: "auto", hint: "Left empty, it is the date the contract is sent." },
  { key: "CLIENT_NAME", label: "Client name", source: "contract" },
  { key: "CLIENT_EMAIL", label: "Client email", source: "contract" },
  { key: "CLIENT_ADDRESS", label: "Client contact address", source: "booking" },
  { key: "PHOTOGRAPHER_NAME", label: "Photographer name", source: "settings" },
  { key: "PHOTOGRAPHER_EMAIL", label: "Photographer email", source: "settings" },
  { key: "SESSION_TYPE", label: "Session type", source: "booking" },
  { key: "SESSION_DATE", label: "Session date", source: "booking" },
  { key: "SESSION_TIME", label: "Session time", source: "booking" },
  { key: "SESSION_DURATION", label: "Session length", source: "booking" },
  { key: "SESSION_LOCATION", label: "Session location", source: "booking" },
  { key: "CITY", label: "City", source: "booking" },
  { key: "COUNTY", label: "County", source: "booking", hint: "The county the session takes place in." },
  { key: "DESCRIPTION_OF_SERVICES", label: "Description of services", source: "booking", multiline: true },
  { key: "ADD_ONS", label: "Add-ons", source: "booking", multiline: true },
  { key: "DELIVERY_TIMELINE", label: "Delivery timeline", source: "booking" },
  { key: "TOTAL_FEE", label: "Total fee", source: "booking" },
  { key: "TRAVEL_FEE", label: "Travel fee", source: "booking" },
  { key: "RETAINER", label: "Retainer", source: "booking" },
  { key: "RETAINER_DUE_DATE", label: "Retainer due date", source: "booking" },
  { key: "REMAINING", label: "Remaining amount", source: "booking" },
  { key: "FINAL_DATE", label: "Remaining amount due date", source: "booking" },
];

export const CONTRACT_FIELD_KEYS: readonly string[] = CONTRACT_FIELDS.map((field) => field.key);
/** The fields the photographer types or confirms on each contract. */
export const EDITABLE_FIELD_KEYS: readonly string[] = CONTRACT_FIELDS.filter((field) => field.source === "booking" || field.key === "EFFECTIVE_DATE").map((field) => field.key);

const FIELD_LABELS = new Map(CONTRACT_FIELDS.map((field) => [field.key, field.label]));
export const contractFieldLabel = (key: string): string => FIELD_LABELS.get(key) ?? key;

export type ContractVariables = Record<string, string>;

/**
 * Every field's value for one contract. The parties come from the contract
 * and the settings, never from a typed-over variable; an empty effective
 * date is the day the contract goes out.
 */
export function contractValues(
  contract: Pick<ContractRow, "contract_number" | "client_name" | "client_email" | "variables">, settings: ContractSettings, today: string,
): ContractVariables {
  return {
    ...contract.variables,
    CONTRACT_NUMBER: String(contract.contract_number),
    EFFECTIVE_DATE: (contract.variables.EFFECTIVE_DATE ?? "").trim() || formatLongDate(today),
    CLIENT_NAME: contract.client_name.trim(),
    CLIENT_EMAIL: contract.client_email.trim(),
    PHOTOGRAPHER_NAME: settings.photographer_name.trim(),
    PHOTOGRAPHER_EMAIL: settings.photographer_email.trim(),
  };
}

/** "Marin" and "Marin County" both read "Marin County"; never "County County". */
export function countyLabel(raw: string | null | undefined): string {
  const name = String(raw ?? "").replace(/\s+/g, " ").trim().replace(/(?:\s+county)+$/i, "");
  return name ? `${name} County` : "";
}

/** "Graduation photography" is written "Graduation": the agreement's own sentence supplies "portrait session of". */
export function sessionTypeLabel(serviceLabel: string): string {
  return serviceLabel.trim().replace(/\s+(?:session|photography)$/i, "");
}

const DATE_STANDING: Record<string, string> = {
  proposed: "was requested in email and is not yet confirmed",
  conflicting: "is still open: more than one date is on the table",
  inquiry: "comes from the inquiry form and was not confirmed in email",
};
const TIME_STANDING: Record<string, string> = {
  calculated: "is suggested from sunset and has not been confirmed by the client",
  proposed: "was requested in email and has not been confirmed",
};

const money = (cents: number | null | undefined) => (cents === null || cents === undefined ? "" : formatCents(cents));

function draftReasons(draft: InvoiceDraft, services: ContractServices | null): string[] {
  const { session, pricing } = draft;
  const reasons: (string | null | undefined | false)[] = [
    !session.date && "No session date is known yet.",
    session.date && DATE_STANDING[session.dateStatus] && `The session date ${DATE_STANDING[session.dateStatus]}. The balance due date uses the same date.`,
    session.time && TIME_STANDING[session.timeDetail.status] && `The session time ${session.time} ${TIME_STANDING[session.timeDetail.status]}.`,
    !session.time && (session.timeDetail.unresolvedReason ?? "No session time is known yet."),
    session.county.status === "review" && session.county.reason,
    pricing.totalCents === null && "The total is not settled. Enter it once it is agreed.",
    ...draft.reviewReasons.filter((reason) => !/due date/i.test(reason)),
    ...(services ? services.reviewReasons : ["No description of services could be suggested. Write it by hand."]),
  ];
  return [...new Set(reasons.filter((reason): reason is string => Boolean(reason)))];
}

/** A booking's field values, with everything a person should look at before the contract goes out. */
export function variablesFromDraft(draft: InvoiceDraft, services: ContractServices | null, serviceLabel: string): { variables: ContractVariables; reviewReasons: string[] } {
  const { session, pricing } = draft;
  const sessionDate = formatLongDate(session.date);
  const variables: ContractVariables = {
    CLIENT_ADDRESS: draft.client.email.trim().toLowerCase(),
    SESSION_TYPE: sessionTypeLabel(serviceLabel),
    SESSION_DATE: sessionDate,
    SESSION_TIME: session.time ?? "",
    SESSION_DURATION: session.durationMinutes ? `${session.durationMinutes} minutes` : "",
    SESSION_LOCATION: session.location ?? "",
    CITY: session.city ?? "",
    COUNTY: countyLabel(session.county.name),
    DESCRIPTION_OF_SERVICES: services?.text ?? "",
    ADD_ONS: pricing.addOns.map((addOn) => (addOn.quantity > 1 ? `${addOn.label} × ${addOn.quantity}` : addOn.label)).join("\n"),
    DELIVERY_TIMELINE: services?.deliveryTurnaround ?? session.deliveryTurnaround,
    TOTAL_FEE: money(pricing.totalCents),
    TRAVEL_FEE: money(pricing.travel.amountCents),
    RETAINER: money(pricing.depositCents),
    RETAINER_DUE_DATE: formatLongDate(draft.dueDate),
    REMAINING: money(pricing.remainingCents),
    FINAL_DATE: sessionDate,
  };
  return { variables, reviewReasons: draftReasons(draft, services) };
}

/**
 * What an invoice settles, laid over the booking's values: the money, its
 * due dates and the session as the invoice states it. Empty invoice fields
 * never blank a value the booking supplied.
 */
export function variablesFromInvoice(record: InvoiceRecord): ContractVariables {
  const { invoice, schedule } = record;
  const retainer = schedule.find((row) => row.kind === "retainer") ?? schedule[0];
  const balance = schedule.find((row) => row.kind === "balance") ?? (schedule.length > 1 ? schedule[schedule.length - 1] : undefined);
  const travelCents = record.items.filter((item) => item.kind === "travel").reduce((sum, item) => sum + item.quantity * item.unit_cents, 0);
  const values: ContractVariables = {
    SESSION_TYPE: sessionTypeLabel(invoice.service_label),
    SESSION_DATE: formatLongDate(invoice.session_date),
    SESSION_TIME: invoice.session_time,
    SESSION_LOCATION: invoice.location,
    CITY: invoice.city,
    COUNTY: countyLabel(invoice.county),
    ADD_ONS: record.items.filter((item) => item.kind === "add_on").map((item) => (item.quantity > 1 ? `${item.name} × ${item.quantity}` : item.name)).join("\n"),
    TOTAL_FEE: money(invoice.total_cents),
    TRAVEL_FEE: travelCents ? money(travelCents) : "",
    RETAINER: retainer ? money(retainer.amount_cents) : "",
    RETAINER_DUE_DATE: formatLongDate(retainer?.due_date ?? null),
    REMAINING: money(balance ? balance.amount_cents : retainer ? invoice.total_cents - retainer.amount_cents : null),
    FINAL_DATE: formatLongDate(balance?.due_date ?? null) || formatLongDate(invoice.session_date),
  };
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value.trim() !== ""));
}
