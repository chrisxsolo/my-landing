import type { SupabaseClient } from "@supabase/supabase-js";
import { InvoiceError } from "@/lib/invoices/errors";
import { answerProblem, PREPARATION_TABLE, type BookingPreparation } from "./schema";
import { checked } from "./store";

/** Public projection only. The caller must resolve the booking link before reading. */
export async function loadBookingPreparation(db: SupabaseClient, invoiceId: string): Promise<BookingPreparation | null> {
  const row = checked(await db.from(PREPARATION_TABLE).select("client_email,prep_message,questions,answers,submitted_at,revision,invoice:invoices!inner(client_email)").eq("invoice_id", invoiceId).maybeSingle()) as (BookingPreparation & { client_email: string; invoice: { client_email: string } }) | null;
  if (!row || row.client_email.trim().toLowerCase() !== row.invoice.client_email.trim().toLowerCase()) return null;
  return { prep_message: row.prep_message, questions: row.questions, answers: row.answers, submitted_at: row.submitted_at, revision: row.revision };
}

export async function submitQuestionnaire(db: SupabaseClient, invoiceId: string, linkVersion: number, revision: number, answers: Record<string, string>) {
  const preparation = await loadBookingPreparation(db, invoiceId);
  if (!preparation) throw new InvoiceError("questionnaire_missing", 404, "There is no questionnaire for this booking.");
  const problem = answerProblem(preparation.questions, answers);
  if (problem) throw new InvoiceError("questionnaire_invalid", 400, problem);
  checked(await db.rpc("submit_booking_questionnaire", { p_invoice_id: invoiceId, p_link_version: linkVersion, p_revision: revision, p_answers: answers }));
  return loadBookingPreparation(db, invoiceId);
}
