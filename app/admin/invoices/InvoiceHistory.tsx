"use client";
import { PT } from "@/lib/pacific";
// The invoice's audit trail: every change, payment, view and email, newest
// first. Read-only: the database does not allow this history to be edited.

import { T } from "./editorTheme";
import { formatCents } from "@/lib/invoices/money";
import type { InvoiceEmailRow, InvoiceEventRow } from "@/lib/invoices/types";
import { Panel, PanelTitle } from "./ui";

const EVENT_LABELS: Readonly<Record<string, string>> = {
  created: "Draft created", saved: "Draft saved", issued: "Issued to the client", revised: "Revised after issue", viewed: "First opened by the client",
  voided: "Voided", link_rotated: "Client link replaced", payment_recorded: "Payment recorded", payment_attached: "Ledger payment applied",
  payment_detached: "Payment removed from this invoice", payment_voided: "Payment reversed", payment_refunded: "Payment refunded",
  email_sent: "Email sent", email_failed: "Email failed to send", recalculated: "Recalculated from the booking",
  payment_reported: "Client reported a payment (unverified)", payment_report_verified: "Payment report verified against a recorded payment",
  payment_report_dismissed: "Payment report dismissed", payment_report_notified: "You were emailed about a payment report",
  payment_report_notice_failed: "Email about a payment report could not be delivered",
};
const EMAIL_KINDS: Record<InvoiceEmailRow["kind"], string> = { invoice: "Invoice email", reminder: "Reminder", receipt: "Payment receipt" };

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: PT, month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

function eventDetail(event: InvoiceEventRow): string {
  const { amount_cents: amount, method, reason } = event.detail as { amount_cents?: number; method?: string; reason?: string };
  return [typeof amount === "number" ? formatCents(amount) : null, method, reason && `“${reason}”`].filter(Boolean).join(" · ");
}

export function InvoiceHistory({ events, emails }: { events: InvoiceEventRow[]; emails: InvoiceEmailRow[] }) {
  return (
    <Panel>
      <PanelTitle kicker="Audit trail" title="History" />
      {emails.length > 0 && (
        <ul className="mb-4">
          {emails.map((email) => (
            <li key={email.id} className="py-2 text-sm" style={{ borderTop: `1px solid ${T.rowBorder}`, color: T.ink }}>
              <span style={{ color: email.status === "sent" ? T.green : email.status === "failed" ? T.red : T.amber }}>{email.status === "sent" ? "✓" : email.status === "failed" ? "✕" : "…"}</span>{" "}
              {EMAIL_KINDS[email.kind]} to {email.to_email}
              <span className="block text-xs" style={{ color: T.inkSoft }}>{when(email.sent_at ?? email.created_at)} · {email.subject}{email.error ? ` · ${email.error}` : ""}</span>
            </li>
          ))}
        </ul>
      )}
      <ul>
        {events.map((event) => (
          <li key={event.id} className="flex flex-wrap justify-between gap-x-4 py-1.5 text-sm" style={{ borderTop: `1px solid ${T.rowBorder}` }}>
            <span style={{ color: T.ink }}>{EVENT_LABELS[event.kind] ?? event.kind.replace(/_/g, " ")}<span style={{ color: T.inkSoft }}>{eventDetail(event) ? ` · ${eventDetail(event)}` : ""}</span></span>
            <span className="text-xs" style={{ color: T.inkFaint, fontFamily: T.mono }}>{when(event.created_at)}</span>
          </li>
        ))}
        {!events.length && <li className="text-sm" style={{ color: T.inkSoft }}>Nothing yet.</li>}
      </ul>
    </Panel>
  );
}
