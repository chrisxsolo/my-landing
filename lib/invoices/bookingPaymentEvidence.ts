// Shared by payment projection and reversal: an invoice's first installment
// must be covered before its payments count as booking confirmation.
import type { SupabaseClient } from "@supabase/supabase-js";
import { INVOICES_TABLE, INVOICE_SCHEDULE_TABLE, LEDGER_TABLE } from "./constants";

type Payment = { inquiry_id: number; invoice_id: string | null; amount_cents: number };
type Invoice = { id: string; status: string };
type Installment = { invoice_id: string; position: number; amount_cents: number };
export type BookingPaymentEvidence = "none" | "covered" | "underfunded";
const PAGE_SIZE = 500;

async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await page(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

function coversBooking(payments: Payment[], invoices: Invoice[], schedule: Installment[]): boolean {
  return [...new Set(payments.map((payment) => payment.invoice_id))].some((id) => {
    const invoice = invoices.find((row) => row.id === id);
    const first = schedule.find((row) => row.invoice_id === id);
    // A missing invoice or absent/zero schedule provides no reliable threshold.
    // Preserve legacy confirmation rather than clearing independent evidence.
    if (!invoice || invoice.status !== "sent" || !first || first.amount_cents <= 0) return true;
    const paid = payments.filter((payment) => payment.invoice_id === id)
      .reduce((total, payment) => total + payment.amount_cents, 0);
    return paid >= first.amount_cents;
  });
}

export async function bookingPaymentEvidence(db: SupabaseClient, inquiryId: number): Promise<BookingPaymentEvidence> {
  return (await bookingPaymentEvidenceForInquiries(db, [inquiryId])).get(inquiryId) ?? "none";
}

/** Batch the repair screen's checks instead of querying every booking separately. */
export async function bookingPaymentEvidenceForInquiries(db: SupabaseClient, inquiryIds: number[]): Promise<Map<number, BookingPaymentEvidence>> {
  if (!inquiryIds.length) return new Map();
  const payments = await allRows<Payment>((from, to) => db.from(LEDGER_TABLE).select("inquiry_id,invoice_id,amount_cents")
    .in("inquiry_id", inquiryIds).eq("status", "active").order("id").range(from, to));
  const independent = new Set(payments.filter((payment) => !payment.invoice_id).map((payment) => payment.inquiry_id));
  const invoiceIds = [...new Set(payments.filter((payment) => !independent.has(payment.inquiry_id)).map((payment) => payment.invoice_id as string))];
  const [invoices, schedule] = invoiceIds.length ? await Promise.all([
    allRows<Invoice>((from, to) => db.from(INVOICES_TABLE).select("id,status").in("id", invoiceIds).order("id").range(from, to)),
    allRows<Installment>((from, to) => db.from(INVOICE_SCHEDULE_TABLE).select("invoice_id,position,amount_cents")
      .in("invoice_id", invoiceIds).order("position").order("id").range(from, to)),
  ]) : [[], []];
  return new Map(inquiryIds.map((id) => {
    const own = payments.filter((payment) => payment.inquiry_id === id);
    const evidence = !own.length ? "none" : independent.has(id) || coversBooking(own, invoices, schedule) ? "covered" : "underfunded";
    return [id, evidence];
  }));
}
