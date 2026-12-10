// Server-only: where practice documents are allowed to go. It is the Gmail
// address the studio sends from, the same one the email guard compares a
// recipient with, and nothing else: no alias, no plus tag, no typed address.

import { getValidTokens, type GmailTokens } from "../gmailTokens";
import { InvoiceError } from "../invoices/errors";
import { isPracticeInbox } from "./constants";

export type GmailTokenSource = () => Promise<GmailTokens | null>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NO_INBOX = "Connect Gmail from Inquiries first. Practice documents are only ever emailed to your own connected Gmail address.";

/** The connected sending address, lowercased, or null when Gmail is not connected. */
export async function resolvePracticeInbox(tokens: GmailTokenSource = getValidTokens): Promise<string | null> {
  const email = (await tokens())?.email.trim().toLowerCase() ?? "";
  return EMAIL.test(email) ? email : null;
}

export async function requirePracticeInbox(tokens?: GmailTokenSource): Promise<string> {
  const inbox = await resolvePracticeInbox(tokens);
  if (!inbox) throw new InvoiceError("practice_no_inbox", 409, NO_INBOX);
  return inbox;
}

export function practiceRecipientError(inbox: string): InvoiceError {
  return new InvoiceError("practice_recipient_mismatch", 403, `A practice document only goes to your own connected Gmail address (${inbox}). Nothing was sent.`);
}

/** Refuses a practice document addressed anywhere but the practice inbox. Used before a document is issued or emailed. */
export async function assertPracticeRecipient(to: string, tokens?: GmailTokenSource): Promise<string> {
  const inbox = await requirePracticeInbox(tokens);
  if (!isPracticeInbox(to, inbox)) throw practiceRecipientError(inbox);
  return inbox;
}
