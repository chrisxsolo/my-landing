// Server-only: what happens to a booking when a payment is taken back out of
// the ledger. Shared by the Revenue tab's void / refund and by reversing a
// payment on an invoice, so both leave the booking in the same state.
import type { SupabaseClient } from "@supabase/supabase-js";

const PAYMENTS_TABLE = "payments";
const INQUIRIES_TABLE = "inquiries";

/**
 * When the booking has no active payment left, it goes back to unpaid.
 * Returns true when the booking was reverted.
 */
export async function revertBookingWithoutPayments(supabase: SupabaseClient, inquiryId: number): Promise<boolean> {
  const { data: remaining, error } = await supabase
    .from(PAYMENTS_TABLE)
    .select("id")
    .eq("inquiry_id", inquiryId)
    .eq("status", "active");
  if (error) {
    console.error(`[payment-void] could not read remaining payments for inquiry ${inquiryId}:`, error);
    return false;
  }
  if (remaining && remaining.length > 0) return false;

  const { error: updateError } = await supabase.from(INQUIRIES_TABLE).update({
    payment_status: "unpaid",
    payment_note: null,
    payment_detected_at: null,
    booking_confirmed: false,
    deposit_paid_at: null,
  }).eq("id", inquiryId);
  if (updateError) {
    console.error(`[payment-void] could not revert inquiry ${inquiryId}:`, updateError);
    return false;
  }
  return true;
}
