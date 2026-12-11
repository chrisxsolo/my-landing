import type { InvoiceStanding } from "@/lib/invoices/status";
import type { ClientContractStatus } from "@/lib/contracts/status";

export function bookingState(standing: InvoiceStanding, contract: ClientContractStatus | null, pending: boolean, booked: boolean) {
  const initial = standing.installments[0];
  const retainerReceived = standing.settlement === "settled" || Boolean(initial && initial.amount_cents > 0 && initial.remainingCents === 0);
  if (contract === "awaiting_signature") return { title: "Review and sign your agreement", step: "contract" as const };
  if (contract === "expired") return { title: "Your agreement needs a new signing deadline — contact the studio", step: "waiting" as const };
  if (contract === "replaced" || contract === "void" || contract === "declined") return { title: "Contact the studio about your agreement", step: "waiting" as const };
  if (contract !== "completed") return { title: contract === "signature_received" ? "Your signature is received — awaiting the studio" : "Your agreement is being prepared", step: "waiting" as const };
  if (pending) return { title: "Payment reported — awaiting verification", step: "pending" as const };
  if (!retainerReceived) return { title: standing.settlement === "payment_due" ? "Your next step is the initial payment" : "Your payment details are being prepared", step: standing.settlement === "payment_due" ? "payment" as const : "waiting" as const };
  return { title: booked ? "Your booking is confirmed" : "Agreement signed and initial payment received", step: "ready" as const };
}
