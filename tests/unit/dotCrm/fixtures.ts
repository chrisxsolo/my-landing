import { confirmedBookingSchema } from "@/lib/dotCrm/schema";
import type { ContractTemplateRow, ContractSettings } from "@/lib/contracts/types";

export const booking = confirmedBookingSchema.parse({
  inquiry_id: 42, client_email: "synthetic@example.invalid", template_id: "5010f5a5-0000-4000-8000-000000000001",
  service_key: "graduation", service_label: "Graduation portraits", session_date: "2027-05-16", session_time: "17:30", timezone: "America/Los_Angeles",
  location: "Synthetic campus meeting point", duration_minutes: 60, services_description: "60-minute portrait session; 40 edited images",
  currency: "USD", agreed_total_cents: 42500, tax_rate_bps: 0,
  items: [{ kind: "custom", name: "Agreed portrait session", quantity: 1, unit_cents: 42500 }],
  schedule: [{ kind: "retainer", label: "Retainer", amount_cents: 21250, due_date: "2027-05-01" }, { kind: "balance", label: "Balance", amount_cents: 21250, due_date: "2027-05-16" }],
  sign_by: "2027-05-01", confirmed: true, confirmation_source: "Chris confirmed the synthetic test booking.",
});
export const template: ContractTemplateRow = { id: booking.template_id, version: 1, name: "Synthetic agreement", service_keys: ["graduation"],
  body: "[CLIENT_NAME]: [SESSION_DATE] [SESSION_TIME] at [SESSION_LOCATION]. [DESCRIPTION_OF_SERVICES]. Total [TOTAL_FEE]; retainer [RETAINER]; balance [REMAINING]. [CLIENT_ADDRESS] [DELIVERY_TIMELINE]",
  countersign_required: true, archived_at: null, created_at: "2026-01-01", updated_at: "2026-01-01" };
export const studio: ContractSettings = { photographer_name: "Synthetic Studio", photographer_email: "studio@example.invalid", sign_within_days: 7, confirmation_emails_enabled: false, reminders_enabled: false };
export const inquiry = { id: 42, name: "Synthetic Client", email: booking.client_email, phone: null, session_type: "graduation", session_date: null, location: null };
