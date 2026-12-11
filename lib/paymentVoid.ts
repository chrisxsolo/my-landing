// Server-only: what happens to a booking when a payment is taken back out of
// the ledger. Shared by the Revenue tab's void / refund and by reversing a
// payment on an invoice, so both leave the booking in the same state.
import type { SupabaseClient } from "@supabase/supabase-js";
import { bookingPaymentEvidence } from "./invoices/bookingPaymentEvidence";
import { CLOSED_INQUIRY_STATUSES } from "./paymentSyncShared";

const INQUIRIES_TABLE = "inquiries";

/**
 * With no payment evidence left, or only underfunded invoice retainers,
 * the booking goes back to unpaid. Other payment sources still count.
 * Returns true when the booking was reverted.
 */
export async function revertBookingWithoutPayments(supabase: SupabaseClient, inquiryId: number): Promise<boolean> {
  try {
    if (await bookingPaymentEvidence(supabase, inquiryId) === "covered") return false;
  } catch (error) {
    console.error(`[payment-void] could not check remaining payments for inquiry ${inquiryId}:`, error);
    return false;
  }
  const { data: inquiry, error } = await supabase.from(INQUIRIES_TABLE).select("status").eq("id", inquiryId).maybeSingle();
  if (error) {
    console.error(`[payment-void] could not read inquiry ${inquiryId}:`, error);
    return false;
  }
  if (!inquiry || CLOSED_INQUIRY_STATUSES.has(inquiry.status ?? "")) return false;

  const update = supabase.from(INQUIRIES_TABLE).update({
    payment_status: "unpaid",
    payment_note: null,
    payment_detected_at: null,
    booking_confirmed: false,
    deposit_paid_at: null,
  }).eq("id", inquiryId);
  const guarded = inquiry.status === null ? update.is("status", null) : update.eq("status", inquiry.status);
  const { data: updated, error: updateError } = await guarded.select("id");
  if (updateError) {
    console.error(`[payment-void] could not revert inquiry ${inquiryId}:`, updateError);
    return false;
  }
  return (updated?.length ?? 0) > 0;
}
