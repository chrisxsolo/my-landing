import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { loadTemplate } from "@/lib/contracts/templates";
import { templateFields } from "@/lib/contracts/create";
import { formatLongDate } from "@/lib/invoices/document";
import { blankInvoice } from "@/lib/invoices/fromDraft";
import { addCalendarDays } from "@/lib/invoices/deadlinePresets";
import { InvoiceError } from "@/lib/invoices/errors";
import { computeInvoiceTotals, formatCents } from "@/lib/invoices/money";
import { serviceLabelFor } from "@/lib/invoices/rateCard";
import { retainerSchedule } from "@/lib/invoices/schedule";
import { loadInvoiceSettings } from "@/lib/invoices/settings";
import { BUNDLE_PACKAGES } from "./catalog";
import type { BundleInput, BundleReview } from "./schema";

export function validateReview(review: BundleReview): void {
  const { fields, items, schedule } = review.invoice;
  if (!z.email().safeParse(fields.client_email).success) throw new InvoiceError("bundle_client_invalid", 400, "Add a valid client email to this booking first.");
  if (!fields.inquiry_id || review.contract.inquiry_id !== fields.inquiry_id || review.contract.invoice_id !== null)
    throw new InvoiceError("bundle_booking_mismatch", 400, "Choose the same booking for both drafts.");
  if (fields.client_email !== review.contract.client_email || fields.client_name !== review.contract.client_name)
    throw new InvoiceError("bundle_client_mismatch", 400, "Invoice and contract clients must match.");
  const total = computeInvoiceTotals(items, fields.tax_rate_bps).totalCents;
  if (total <= 0 || schedule.reduce((sum, row) => sum + row.amount_cents, 0) !== total)
    throw new InvoiceError("bundle_schedule_mismatch", 400, "The payment schedule must equal the invoice total.");
}

export async function buildBundleReview(db: SupabaseClient, bundle: BundleInput, inquiryId: number, today: string, sessionId: string | null = null): Promise<BundleReview> {
  const pkg = BUNDLE_PACKAGES.find((p) => p.key === bundle.package_key);
  if (!pkg) throw new InvoiceError("bundle_package_missing", 400, "Choose a current catalog package.");
  const [inquiry, template, settings] = await Promise.all([
    db.from("inquiries").select("id,name,email,phone,session_date,location,school").eq("id", inquiryId).single(),
    loadTemplate(db, bundle.template_id), loadInvoiceSettings(db),
  ]);
  if (inquiry.error || !inquiry.data) throw new InvoiceError("bundle_booking_missing", 404, "Booking not found.");
  if (template.archived_at) throw new InvoiceError("bundle_template_archived", 409, "Choose an active contract template.");
  const row = inquiry.data;
  const date = row.session_date?.slice(0, 10) ?? null;
  const balanceDue = date ? addCalendarDays(date, -bundle.balance_days_before) : null;
  const base = blankInvoice(today, settings.default_tax_rate_bps);
  const items = [{ kind: "package" as const, catalog_key: pkg.key, name: pkg.label, description: pkg.description, quantity: 1, unit_cents: pkg.cents }];
  const total = computeInvoiceTotals(items, settings.default_tax_rate_bps).totalCents;
  const schedule = retainerSchedule(total, { retainerDue: addCalendarDays(today, bundle.retainer_due_days), balanceDue }, bundle.retainer_percent);
  const reviewReasons = ["Check the chosen package, travel, add-ons, date and location against the agreed booking before issuing."];
  const fields = { ...base.fields, inquiry_id: inquiryId, client_session_id: sessionId, client_name: row.name ?? "", client_email: (row.email ?? "").toLowerCase(), client_phone: row.phone ?? "",
    service_key: pkg.service, service_label: serviceLabelFor(pkg.service), session_date: date, location: row.location || row.school || "", due_date: balanceDue, review_reasons: reviewReasons };
  return { bundle, invoice: { fields, items, schedule }, contract: {
    ...templateFields(template), inquiry_id: inquiryId, invoice_id: null, client_name: fields.client_name, client_email: fields.client_email,
    service_key: pkg.service, service_label: fields.service_label, session_date: date, sign_by: date, review_reasons: reviewReasons,
    variables: { CLIENT_ADDRESS: fields.client_email, SESSION_TYPE: fields.service_label, SESSION_DATE: formatLongDate(date), SESSION_LOCATION: fields.location,
      SESSION_DURATION: pkg.duration ? `${pkg.duration} minutes` : "", DESCRIPTION_OF_SERVICES: `${pkg.label}\n${pkg.description}`, TOTAL_FEE: formatCents(total),
      RETAINER: formatCents(schedule[0].amount_cents), RETAINER_DUE_DATE: formatLongDate(schedule[0].due_date), REMAINING: formatCents(total - schedule[0].amount_cents), FINAL_DATE: formatLongDate(balanceDue) },
  } };
}
