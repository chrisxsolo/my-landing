"use client";
import { useEffect, useState } from "react";
import { C } from "@/lib/colors";
import type { InvoiceSummary } from "@/lib/invoices/adminView";
import { dueSessionReminder, SESSION_REMINDER_OPTIONS, studioDate, type QuickReminderType } from "@/lib/sessionReminderTiming";
import { invoicesApi, errorMessage } from "../invoices/invoicesApi";
import { InvoiceEmailDialog } from "../invoices/InvoiceEmailDialog";
import { Button, Notice } from "../invoices/ui";
import type { ReminderSession } from "./SessionReminderDialog";

export function SessionReminderActions({ sessions, now = new Date(), onOpen, showToast }: {
  sessions: ReminderSession[]; now?: Date; onOpen: (id: number, type: QuickReminderType) => void; showToast: (message: string, ok?: boolean) => void;
}) {
  const [invoices, setInvoices] = useState<InvoiceSummary[]>([]);
  const [error, setError] = useState("");
  const [selectedInvoice, setSelectedInvoice] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    invoicesApi.list().then(result => { if (active) setInvoices(result.invoices); })
      .catch(failure => { if (active) { console.error("[reminders] Payment actions failed", failure); setError(errorMessage(failure)); } });
    return () => { active = false; };
  }, []);
  const dueSessions = sessions.filter(session => session.booking_confirmed && !["archived", "not_interested"].includes(session.status ?? ""))
    .map(session => ({ session, type: dueSessionReminder(session.session_date, now) }))
    .filter(item => item.type !== null).sort((a, b) => a.session.session_date!.localeCompare(b.session.session_date!));
  const dueInvoices = invoices.filter(invoice => !invoice.practice && invoice.status !== "draft" && invoice.status !== "void" && invoice.outstandingCents > 0 && invoice.dueDate && invoice.dueDate <= studioDate(now));
  return <section aria-label="Session and payment reminders" className="mb-5 rounded-2xl p-4 md:p-5 space-y-3" style={{ background: C.admin.panel, border: `1px solid ${C.admin.amberBorder}` }}>
    <div><h2 className="text-lg font-semibold" style={{ color: C.admin.ink }}>Ready to send</h2><p className="text-xs" style={{ color: C.admin.inkSoft }}>Session check-ins for today · review an email, then send via Gmail</p></div>
    {!dueSessions.length && <p className="text-sm" style={{ color: C.admin.inkFaint }}>No session check-ins due today. Open any calendar session for quick emails.</p>}
    <div className="grid gap-2 md:grid-cols-2">{dueSessions.map(({ session, type }) => <div key={session.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl p-3" style={{ background: C.admin.inset }}>
      <div><p className="text-sm font-bold" style={{ color: C.admin.ink }}>{session.name}</p><p className="text-xs" style={{ color: C.admin.inkFaint }}>{session.session_date}</p></div>
      <div className="flex gap-2"><Button small kind="primary" aria-label={`${SESSION_REMINDER_OPTIONS.find(option => option.id === type)?.label} · ${session.name}`} onClick={() => onOpen(session.id, type!)}>{SESSION_REMINDER_OPTIONS.find(option => option.id === type)?.label}</Button><Button small onClick={() => onOpen(session.id, "payment")} aria-label={`Payment email · ${session.name}`}>Payment email</Button></div>
    </div>)}</div>
    {error && <Notice tone="red">Payment reminders could not load: {error}</Notice>}
    {dueInvoices.map(invoice => <div key={invoice.id} className="flex flex-wrap justify-between items-center gap-2 text-sm" style={{ color: C.admin.ink }}>
      <span>{invoice.clientName} · Invoice #{invoice.number} · payment due {invoice.dueDate}</span>
      {invoice.pendingReports || invoice.scheduleProblem ? <a className="underline" href={`/admin/invoices/${invoice.id}`}>Review payment</a> : <Button small onClick={() => setSelectedInvoice(invoice.id)}>Open payment reminder</Button>}
    </div>)}
    {selectedInvoice && <InvoiceEmailDialog invoiceId={selectedInvoice} kind="reminder" issues={false} onClose={() => setSelectedInvoice(null)} onSent={to => { showToast(`Payment reminder sent to ${to}`); setSelectedInvoice(null); }} />}
  </section>;
}
