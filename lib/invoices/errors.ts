// The invoice functions in Postgres raise short codes ("invoice_conflict").
// This turns one into the sentence a person reads and the HTTP status a
// route answers with, in a single table.

const MESSAGES: Readonly<Record<string, { status: number; message: string }>> = {
  booking_managed: { status: 409, message: "Use Booking approvals to edit or issue these linked documents together." },
  invoice_not_found: { status: 404, message: "Invoice not found." },
  invoice_conflict: { status: 409, message: "This invoice was changed somewhere else. Reload it before saving again." },
  invoice_void: { status: 409, message: "A void invoice cannot be changed." },
  invoice_discount_exceeds_subtotal: { status: 400, message: "The discounts are larger than the items they apply to." },
  invoice_total_too_large: { status: 400, message: "The invoice total is too large." },
  invoice_schedule_mismatch: { status: 400, message: "The payment schedule must add up to the invoice total." },
  invoice_total_below_paid: { status: 400, message: "The total cannot be less than what has already been paid." },
  invoice_missing_client_name: { status: 400, message: "The invoice has no client name." },
  invoice_missing_client_email: { status: 400, message: "The invoice has no usable client email address." },
  invoice_no_items: { status: 400, message: "The invoice has no items." },
  invoice_item_missing_name: { status: 400, message: "Every line needs an item name." },
  invoice_no_total: { status: 400, message: "The invoice has no total." },
  invoice_needs_review: { status: 400, message: "Resolve the items marked for review before sending." },
  invoice_not_issued: { status: 409, message: "Issue the invoice before recording a payment on it." },
  invoice_overpayment: { status: 409, message: "That is more than the outstanding balance." },
  invoice_payment_invalid_amount: { status: 400, message: "Enter a payment amount greater than zero." },
  invoice_payment_missing_key: { status: 400, message: "The payment request was incomplete. Try again." },
  invoice_payment_not_found: { status: 404, message: "That payment is not on this invoice." },
  invoice_payment_not_active: { status: 409, message: "That payment was already reversed." },
  invoice_payment_already_attached: { status: 409, message: "That payment already belongs to an invoice." },
  invoice_payment_other_booking: { status: 409, message: "That payment belongs to a different booking." },
  invoice_reversal_needs_reason: { status: 400, message: "Say why the payment is being reversed." },
  invoice_has_payments: { status: 409, message: "Reverse the payments recorded on this invoice before voiding it." },
  invoice_void_needs_reason: { status: 400, message: "Say why the invoice is being voided." },
  payment_report_link_invalid: { status: 410, message: "This invoice link is no longer current. Use the newest link you were sent." },
  payment_report_missing_key: { status: 400, message: "The report was incomplete. Reload the page and try again." },
  payment_report_key_reused: { status: 409, message: "This report was already sent with different details. Reload the page to see it." },
  payment_report_not_payable: { status: 409, message: "This invoice is not taking payments right now. Contact the studio." },
  payment_report_invalid_amount: { status: 400, message: "Enter the amount you sent, in dollars and cents." },
  payment_report_invalid_text: { status: 400, message: "Keep the name and the reference under 120 characters." },
  payment_report_method_unavailable: { status: 409, message: "That payment method is not available for this invoice." },
  payment_report_nothing_owed: { status: 409, message: "Nothing is owed on this invoice." },
  payment_report_over_balance: { status: 409, message: "That is more than the balance on this invoice. If you paid extra, contact the studio." },
  payment_report_too_many: { status: 429, message: "Several payments are already reported and waiting to be verified. Contact the studio if something looks wrong." },
  payment_report_not_found: { status: 404, message: "That payment report is not on this invoice." },
  payment_report_invalid_resolution: { status: 400, message: "The request was not understood." },
  payment_report_already_resolved: { status: 409, message: "That payment report was already closed. Reload the invoice." },
  payment_report_payment_not_found: { status: 404, message: "That payment is not on this invoice." },
  payment_report_payment_not_active: { status: 409, message: "That payment was reversed, so it cannot verify a report." },
  payment_report_payment_taken: { status: 409, message: "That payment already verifies another report." },
  practice_flag_locked: { status: 409, message: "A practice document stays a practice document, and a real one stays real. That cannot be changed." },
  practice_no_booking_link: { status: 409, message: "A practice document cannot be linked to a booking." },
  practice_cross_link: { status: 409, message: "A practice document and a real one cannot be linked to each other." },
  practice_invoice_no_ledger: { status: 409, message: "Real payments cannot be put on a practice invoice." },
  practice_payment_real_invoice: { status: 409, message: "Practice payments can only go on a practice invoice." },
  practice_recipient_mismatch: { status: 403, message: "A practice document only goes to your own connected Gmail address. Nothing was sent." },
  invoice_issued_cannot_be_deleted: { status: 409, message: "Void this invoice before deleting it." },
};

export class InvoiceError extends Error {
  constructor(readonly code: string, readonly status: number, message: string) {
    super(message);
    this.name = "InvoiceError";
  }
}

/** The InvoiceError for a database error, or null when the error is not one of the invoice codes. */
export function invoiceErrorFrom(error: { message?: string } | null | undefined): InvoiceError | null {
  const code = Object.keys(MESSAGES).find((key) => (error?.message ?? "").includes(key));
  return code ? new InvoiceError(code, MESSAGES[code].status, MESSAGES[code].message) : null;
}

/** Throws the readable error for a failed invoice call; anything unrecognised is logged and reported plainly. */
export function throwInvoiceError(context: string, error: { message?: string }): never {
  const known = invoiceErrorFrom(error);
  if (known) throw known;
  console.error(`[invoices] ${context} failed:`, error);
  throw new InvoiceError("invoice_failed", 500, "The invoice could not be saved. Nothing was changed.");
}
