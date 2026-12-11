"use client";
import { useState } from "react";
import Link from "next/link";
import { C } from "@/lib/colors";
import { dueSessionReminder, SESSION_REMINDER_OPTIONS, type QuickReminderType } from "@/lib/sessionReminderTiming";
import { Button, Dialog } from "../invoices/ui";
import { InvoiceEmailDialog } from "../invoices/InvoiceEmailDialog";
import { ReminderComposer } from "./ReminderComposer";
import { SessionPaymentActions, type InvoiceEmailSelection } from "./SessionPaymentActions";

export interface ReminderSession { id: number; name: string; session_date: string | null; booking_confirmed: boolean | null; status?: string }
export function SessionReminderDialog({ session, initialType, onClose, showToast }: {
  session: ReminderSession; initialType?: QuickReminderType; onClose: () => void; showToast: (message: string, ok?: boolean) => void;
}) {
  const suggested = dueSessionReminder(session.session_date);
  const [type, setType] = useState<QuickReminderType | null>(initialType ?? suggested);
  const [invoice, setInvoice] = useState<InvoiceEmailSelection | null>(null);
  if (invoice) return <InvoiceEmailDialog invoiceId={invoice.id} kind={invoice.kind} issues={false} onClose={() => setInvoice(null)} onSent={to => { showToast(`Email sent to ${to}`); onClose(); }} />;
  return <Dialog title={`Quick emails · ${session.name}`} onClose={onClose} wide>
    <div className="space-y-4">
      <div className="flex flex-wrap justify-between gap-2 text-sm" style={{ color: C.admin.inkSoft }}>
        <p>Session: {session.session_date ?? "Date not set"}{suggested && type === suggested ? " · Suggested reminder selected for today" : " · Choose a message and check its timing before sending"}</p>
        <Link href={`/admin/conversation/${session.id}`} className="underline">Open client</Link>
      </div>
      <div className="flex flex-wrap gap-2" aria-label="Email type">
        {[...SESSION_REMINDER_OPTIONS, { id: "payment" as const, label: "Payment email" }].map(option => <Button key={option.id} small kind={type === option.id ? "primary" : "ghost"} aria-pressed={type === option.id} onClick={() => setType(option.id)}>{option.label}</Button>)}
      </div>
      {type === "payment" ? <SessionPaymentActions inquiryId={session.id} onInvoice={setInvoice} showToast={showToast} />
        : type ? <ReminderComposer key={`${session.id}:${type}`} inquiryId={session.id} type={type} showToast={showToast} /> : <p className="text-sm" style={{ color: C.admin.inkSoft }}>No session check-in is due today. Choose an email above to prepare a draft.</p>}
    </div>
  </Dialog>;
}
