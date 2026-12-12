// Server-only: one email as the raw message the Gmail API sends, with a
// plain-text part beside the HTML so it reads everywhere.

import { randomBytes } from "crypto";

export interface RawEmail {
  messageId?: string;
  fromName: string;
  fromEmail: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}

/** Header values never carry a line break: that is how a header is injected. */
function headerSafe(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

/** RFC 2047 for anything outside printable ASCII. */
function encodedWord(value: string): string {
  const clean = headerSafe(value);
  return /^[\x20-\x7e]*$/.test(clean) ? clean : `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

function displayName(name: string): string {
  const clean = headerSafe(name).replace(/["\\<>]/g, "");
  return /^[\x20-\x7e]*$/.test(clean) ? `"${clean}"` : encodedWord(clean);
}

function base64Part(contentType: string, body: string): string {
  const encoded = Buffer.from(body, "utf8").toString("base64").match(/.{1,76}/g)?.join("\r\n") ?? "";
  return [`Content-Type: ${contentType}; charset=UTF-8`, "Content-Transfer-Encoding: base64", "", encoded].join("\r\n");
}

/** The base64url message for `users/me/messages/send`. */
export function rawMimeMessage(email: RawEmail): string {
  const boundary = `sxs_${randomBytes(12).toString("hex")}`;
  const message = [
    `From: ${displayName(email.fromName)} <${headerSafe(email.fromEmail)}>`,
    `To: ${headerSafe(email.to)}`,
    `Subject: ${encodedWord(email.subject)}`,
    ...(email.messageId ? [`Message-ID: <${headerSafe(email.messageId)}>`] : []),
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    base64Part("text/plain", email.text),
    `--${boundary}`,
    base64Part("text/html", email.html),
    `--${boundary}--`,
    "",
  ].join("\r\n");
  return Buffer.from(message, "utf8").toString("base64url");
}
