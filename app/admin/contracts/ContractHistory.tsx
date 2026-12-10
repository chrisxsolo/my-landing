"use client";
// The contract's audit trail: every save, view, code, signature and email,
// newest first. Read-only: the database does not allow this history to be edited.

import { T } from "@/app/admin/adminTheme";
import type { ContractEmailRow, ContractEventRow } from "@/lib/contracts/types";
import { Panel, PanelTitle } from "../invoices/ui";
import { dateTime } from "./ui";

const EVENT_LABELS: Readonly<Record<string, string>> = {
  created: "Draft created", saved: "Draft saved", issued: "Sent: text frozen and client link opened", viewed: "First opened by the client",
  code_sent: "Sign-in code emailed", code_rejected: "Wrong sign-in code entered", email_verified: "Client's email verified",
  signed: "Signed", completed: "Every signature is in", declined: "Declined by the client", voided: "Voided",
  superseded: "Replaced by a newer contract", link_rotated: "Client link replaced", pdf_stored: "Completed PDF stored",
  email_sent: "Email sent", email_failed: "Email failed to send",
  document_integrity_failed: "Text no longer matches its fingerprint", pdf_integrity_failed: "Stored PDF no longer matches its fingerprint",
};
const EMAIL_KINDS: Readonly<Record<string, string>> = {
  contract: "Contract email", reminder: "Signature reminder", code: "Sign-in code", signed: "Signed confirmation", completed: "Completed copy",
};
const EMAIL_MARKS: Record<ContractEmailRow["status"], { mark: string; color: string; word: string }> = {
  sent: { mark: "✓", color: T.green, word: "Sent" }, failed: { mark: "✕", color: T.red, word: "Failed" }, sending: { mark: "…", color: T.amber, word: "Not finished" },
};
const ACTORS: Readonly<Record<string, string>> = { admin: "you", client: "client", system: "system" };

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);

function eventDetail(event: ContractEventRow): string {
  const { role, signer_name: signer, kind, to, email, reason, by_contract_number: replacement, ip_address: ip } = event.detail;
  const parts = [
    text(role) && `as ${text(role)}`, text(signer), text(kind) && (EMAIL_KINDS[kind as string] ?? text(kind)), text(to) && `to ${text(to)}`, text(email),
    text(reason) && `“${text(reason)}”`, typeof replacement === "number" ? `by #${replacement}` : null, text(ip) && `IP ${text(ip)}`,
  ];
  return parts.filter(Boolean).join(" · ");
}

function EmailLog({ emails }: { emails: ContractEmailRow[] }) {
  return (
    <ul className="mb-4">
      {emails.map((email) => {
        const { mark, color, word } = EMAIL_MARKS[email.status];
        return (
          <li key={email.id} className="py-2 text-sm" style={{ borderTop: `1px solid ${T.rowBorder}`, color: T.ink }}>
            <span style={{ color }}><span aria-hidden>{mark}</span> {word}:</span>{" "}
            {EMAIL_KINDS[email.kind] ?? email.kind} to {email.to_email}
            <span className="block text-xs" style={{ color: T.inkSoft }}>{dateTime(email.sent_at ?? email.created_at)} · {email.subject}{email.error ? ` · ${email.error}` : ""}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function ContractHistory({ events, emails }: { events: ContractEventRow[]; emails: ContractEmailRow[] }) {
  return (
    <Panel>
      <PanelTitle kicker="Audit trail" title="History" />
      {emails.length > 0 && <EmailLog emails={emails} />}
      <ul>
        {events.map((event) => {
          const detail = eventDetail(event);
          return (
            <li key={event.id} className="flex flex-wrap justify-between gap-x-4 py-1.5 text-sm" style={{ borderTop: `1px solid ${T.rowBorder}` }}>
              <span className="min-w-0 break-words" style={{ color: T.ink }}>
                {EVENT_LABELS[event.kind] ?? event.kind.replace(/_/g, " ")}<span style={{ color: T.inkSoft }}>{detail ? ` · ${detail}` : ""}</span>
              </span>
              <span className="text-xs" style={{ color: T.inkFaint, fontFamily: T.mono }}>{dateTime(event.created_at)} · {ACTORS[event.actor] ?? event.actor}</span>
            </li>
          );
        })}
        {!events.length && <li className="text-sm" style={{ color: T.inkSoft }}>Nothing yet.</li>}
      </ul>
    </Panel>
  );
}
