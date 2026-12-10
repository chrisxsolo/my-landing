// The emails a contract sends, as text and HTML. Pure: nothing here sends.
// Every message is a draft the photographer can edit before it goes, except
// the sign-in code, which is the one email a client asks for themselves.

import { C } from "../colors";
import { documentEmailShell, emailButton, emailParagraphs, escapeHtml } from "../clientDocumentEmail";
import { practiceBannerRow, sessionPhrase } from "../invoices/email";
import { PRACTICE_NOTICE, practiceSubject } from "../practice/constants";
import { CODE_MINUTES, type ContractEmailKind } from "./constants";
import type { ContractDocument } from "./document";

export interface ContractEmailDraft { kind: ContractEmailKind; subject: string; message: string }
export interface ContractEmail { subject: string; message: string; to: string; html: string; text: string }

const BUTTONS: Record<ContractEmailKind, string> = {
  contract: "Review & Sign Contract", reminder: "Review & Sign Contract", signed: "View contract", completed: "View signed contract",
};

const hello = (doc: ContractDocument) => `Hi ${doc.client.firstName || "there"},`;

const DEFAULT_MESSAGES: Record<ContractEmailKind, (doc: ContractDocument) => string> = {
  contract: (doc) => [
    hello(doc),
    `Here is your photography agreement with ${doc.business.name}${sessionPhrase(doc.session.type)}.`,
    "Please read it through, then sign it online using the button below. You will be asked to confirm your email address with a short code first. It takes a couple of minutes and works on a phone.",
  ].join("\n\n"),
  reminder: (doc) => [
    hello(doc),
    `A friendly reminder that your photography agreement with ${doc.business.name} is waiting for your signature.`,
    "If you have any questions about it, just reply to this email.",
  ].join("\n\n"),
  signed: (doc) => [
    hello(doc),
    doc.status === "completed"
      ? "Thank you! Your signature on the photography agreement has been received and the agreement is complete."
      : `Thank you! Your signature on the photography agreement has been received. It will be complete once ${doc.business.name} has signed as well.`,
  ].join("\n\n"),
  completed: (doc) => [
    hello(doc),
    "Your photography agreement is now signed by everyone. You can view and download the completed copy at any time using the button below.",
  ].join("\n\n"),
};

const SUBJECTS: Record<ContractEmailKind, (doc: ContractDocument) => string> = {
  contract: (doc) => `Your photography agreement with ${doc.business.name}`,
  reminder: (doc) => `Reminder: your photography agreement with ${doc.business.name}`,
  signed: (doc) => `Signature received: your agreement with ${doc.business.name}`,
  completed: (doc) => `Your signed agreement with ${doc.business.name}`,
};

export function contractEmailDraft(doc: ContractDocument, kind: ContractEmailKind): ContractEmailDraft {
  const subject = SUBJECTS[kind](doc);
  return { kind, subject: doc.practice ? practiceSubject(subject) : subject, message: DEFAULT_MESSAGES[kind](doc) };
}

function summaryRows(doc: ContractDocument): [string, string][] {
  const rows: ([string, string] | null)[] = [
    ["Contract", `#${doc.number}`],
    doc.session.type ? ["Session", doc.session.type] : null,
    doc.session.date ? ["Date", [doc.session.date, doc.session.time].filter(Boolean).join(" at ")] : null,
    doc.session.location ? ["Location", doc.session.location] : null,
  ];
  return rows.filter((row): row is [string, string] => row !== null);
}

function htmlBody(doc: ContractDocument, draft: ContractEmailDraft, linkUrl: string): string {
  const heading = draft.kind === "contract" || draft.kind === "reminder" ? "Your contract to review and sign" : doc.status === "completed" ? "Your signed contract" : "Your signature was received";
  const summary = `${heading}<br><strong style="font-size:21px;">${escapeHtml(doc.client.name)} Contract</strong>`;
  const inner = `<tr><td style="padding:0 30px;">${emailParagraphs(draft.message)}</td></tr>${emailButton(BUTTONS[draft.kind], linkUrl)}
<tr><td align="center" style="padding:0 30px 40px;font-size:12px;line-height:1.7;color:${C.document.ink};">This link is private to you. Please do not forward it.</td></tr>`;
  const contact = doc.business.contactEmail ? `Questions? Reply to this email or write to ${doc.business.contactEmail}.` : "Questions? Reply to this email.";
  return documentEmailShell(doc.business.name, summary, inner, contact, practiceBannerRow(doc.practice));
}

function textBody(doc: ContractDocument, draft: ContractEmailDraft, linkUrl: string): string {
  const summary = summaryRows(doc).map(([label, value]) => `${label}: ${value}`).join("\n");
  return `${doc.practice ? `${PRACTICE_NOTICE}\n\n` : ""}${draft.message.trim()}\n\n${summary}\n\n${BUTTONS[draft.kind]}: ${linkUrl}\n\n${doc.business.name}`;
}

/** The finished email. `linkUrl` is the client's private contract link. */
export function buildContractEmail(doc: ContractDocument, draft: ContractEmailDraft, to: string, linkUrl: string): ContractEmail {
  // The practice tag is put back even when the photographer edited it out of the subject.
  const subject = doc.practice ? practiceSubject(draft.subject) : draft.subject;
  return { subject, message: draft.message, to, html: htmlBody(doc, draft, linkUrl), text: textBody(doc, draft, linkUrl) };
}

/** The sign-in code email. It carries the code and nothing about the contract's terms. */
export function buildCodeEmail(businessName: string, code: string, to: string, practice = false): ContractEmail {
  const plainSubject = `${code} is your code to sign with ${businessName}`;
  const subject = practice ? practiceSubject(plainSubject) : plainSubject;
  const message = `${practice ? `${PRACTICE_NOTICE} ` : ""}Your code to sign your photography agreement with ${businessName} is ${code}. It works for ${CODE_MINUTES} minutes. If you did not ask for it, you can ignore this email: nothing is signed without it.`;
  const inner = `<tr><td style="padding:28px 32px 8px;">${emailParagraphs(`Enter this code on the contract page to confirm your email address:`)}
<p style="margin:0 0 20px;font-family:'Courier New',monospace;font-size:34px;letter-spacing:0.3em;font-weight:700;color:${C.document.ink};">${escapeHtml(code)}</p>
${emailParagraphs(`It works for ${CODE_MINUTES} minutes.`)}</td></tr>`;
  return { subject, message, to, html: documentEmailShell(businessName, "Your sign-in code", inner, "If you did not ask for this code, you can ignore this email: nothing is signed without it.", practiceBannerRow(practice)), text: message };
}
