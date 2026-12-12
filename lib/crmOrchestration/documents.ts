import type { automaticPreflight } from "@/lib/bookingApprovals/store";
import { block } from "@/lib/bookingApprovals/pricing";
import type { Inquiry } from "@/lib/bookingApprovals/model";

type Native = Awaited<ReturnType<typeof automaticPreflight>>;

// All three roles inspect the very same native review, after pricing, template and calendar validation.
export function invoiceRole({ review, total, facts }: Native, person: Inquiry) {
  const { fields, schedule } = review.invoice;
  if (fields.inquiry_id !== person.id || fields.client_email !== person.email.trim().toLowerCase() ||
    fields.client_name !== facts.name || fields.session_date !== facts.date || fields.session_time !== facts.time ||
    fields.location !== facts.location || fields.client_session_id || schedule.reduce((n, line) => n + line.amount_cents, 0) !== total)
    block("Invoice identity or schedule changed.");
  return review.invoice;
}

export function contractRole({ review }: Native, invoice: Native["review"]["invoice"]) {
  const { contract, bundle } = review;
  const { fields } = invoice;
  if (contract.client_email !== fields.client_email || contract.client_name !== fields.client_name ||
    contract.inquiry_id !== fields.inquiry_id || contract.template_id !== bundle.template_id ||
    contract.session_date !== fields.session_date || contract.variables.SESSION_LOCATION !== fields.location ||
    contract.service_key !== fields.service_key || contract.invoice_id) block("Contract identity or template changed.");
  return contract;
}

export function galleryRole({ gallery }: Native) {
  if (gallery.privacy !== "client_only") block("Gallery must be private.");
  return { ...gallery, expires_at: null };
}

export function documentRoles(payload: Native, person: Inquiry) {
  const invoice = invoiceRole(payload, person);
  const contract = contractRole(payload, invoice);
  return { ...payload, review: { ...payload.review, invoice, contract }, gallery: galleryRole(payload) };
}
