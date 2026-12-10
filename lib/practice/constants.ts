// Practice documents: invoices and contracts the photographer sends to their
// own inbox to rehearse the real workflow. Pure: safe to import anywhere.
//
// Whether a document is practice is never read from anything here. It is the
// is_practice column, which only the database sets and never changes.

import type { PaymentInstructions } from "../invoices/settings";

/** The one practice client. Every practice document is addressed to this name at the connected Gmail address. */
export const PRACTICE_CLIENT_NAME = "Practice Client — Chris";

/** Leads every practice email's subject, whatever the photographer typed. */
export const PRACTICE_SUBJECT_TAG = "[PRACTICE]";

export const PRACTICE_BADGE = "Practice";

/** Shown wherever a practice document is: the admin, the client page, the PDF and the email. */
/** In the body of every practice email. The payment detectors drop any message that carries it (lib/paymentReportNotice.ts). */
export const PRACTICE_MAIL_PHRASE = "This is not a real booking and no money is owed";
export const PRACTICE_NOTICE = `Practice document. ${PRACTICE_MAIL_PHRASE}.`;

export const PRACTICE_PAYMENT_NOTE = "Practice only. Do not send money: these are placeholders, not real payment details.";

/** The synthetic invoice: $100.00, paid as $50.00 + $50.00 with a deadline each. */
export const PRACTICE_TOTAL_CENTS = 10_000;
export const PRACTICE_ITEM_NAME = "Practice session (not a real booking)";
export const PRACTICE_SERVICE_LABEL = "Practice session";
/** Days from today for the first payment, the last payment and the contract's sign-by date. */
export const PRACTICE_FIRST_DUE_DAYS = 3;
export const PRACTICE_FINAL_DUE_DAYS = 14;
export const PRACTICE_SIGN_BY_DAYS = 7;
export const PRACTICE_SESSION_DAYS = 30;

export const PRACTICE_RESET_REASON = "Practice reset";

/** The subject with the practice tag in front, once. */
export function practiceSubject(subject: string): string {
  const trimmed = subject.trim();
  return trimmed.toUpperCase().startsWith(PRACTICE_SUBJECT_TAG) ? trimmed : `${PRACTICE_SUBJECT_TAG} ${trimmed}`;
}

/** Exact match after trimming and lowercasing. A plus tag or an alias is a different address. */
export function isPracticeInbox(to: string, inbox: string | null | undefined): boolean {
  return Boolean(inbox) && to.trim().toLowerCase() === String(inbox).trim().toLowerCase();
}

/** What a practice invoice shows in place of the real Zelle and Venmo details: no handle that works, no link, no QR code. */
export function practicePaymentInstructions(invoiceNumber: number): PaymentInstructions {
  return {
    methods: [
      { method: "zelle", label: "Zelle", recipientName: "Practice only", handle: "practice@example.com", link: null, qrUrl: null },
      { method: "venmo", label: "Venmo", recipientName: "Practice only", handle: "practice only (no Venmo account)", link: null, qrUrl: null },
    ],
    note: PRACTICE_PAYMENT_NOTE,
    reference: `Practice #${invoiceNumber}`,
  };
}
