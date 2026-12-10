// The studio's own "a client says they sent a payment" email, and how every
// payment detector recognises it.
//
// That email is an unverified claim written by this site. It lands in the same
// inbox Sync All and Check payment read, and it names a client, an amount and
// a method, so without a hard rule it could be read back as proof of payment.
// The rule lives here, in one place: the notice is built with these markers,
// searches that are not limited to a payment provider's address exclude it,
// and any message carrying a marker is dropped before a model sees it.

/** The fixed start of the notice's subject line. */
export const PAYMENT_REPORT_NOTICE_SUBJECT = "Client reported payment — verification needed";

/** Printed in the body of every notice, so a forwarded or re-subjected copy is still recognised. */
export const PAYMENT_REPORT_NOTICE_MARKER = "soloxsnaps-unverified-payment-report";

/** A mail header on the notice. Detection does not depend on it: Gmail search cannot see custom headers. */
export const PAYMENT_REPORT_NOTICE_HEADER = "X-SoloXSnaps-Notice";
export const PAYMENT_REPORT_NOTICE_HEADER_VALUE = "payment-report";

const SUBJECT_PHRASE = "client reported payment";
const GMAIL_EXCLUSION = `-subject:"${SUBJECT_PHRASE}" -"${PAYMENT_REPORT_NOTICE_MARKER}"`;

export interface NoticeCandidate {
  subject?: string | null;
  /** The message body, or any text that includes it. */
  text?: string | null;
}

/** True for the studio's own payment-report notice, however it reached the inbox. Never payment evidence. */
export function isPaymentReportNotice(message: NoticeCandidate): boolean {
  const subject = (message.subject ?? "").toLowerCase();
  const text = (message.text ?? "").toLowerCase();
  return subject.includes(SUBJECT_PHRASE) || text.includes(PAYMENT_REPORT_NOTICE_MARKER) || text.includes(SUBJECT_PHRASE);
}

/** The same Gmail search, without the studio's payment-report notices. For any search not limited to a provider's sender. */
export function excludePaymentReportNotices(query: string): string {
  return `${query} ${GMAIL_EXCLUSION}`;
}
