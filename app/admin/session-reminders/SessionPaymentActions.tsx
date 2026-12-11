"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { C } from "@/lib/colors";
import type { InvoiceSummary } from "@/lib/invoices/adminView";
import { invoicesApi, errorMessage, type EmailKind } from "../invoices/invoicesApi";
import { Button, Notice } from "../invoices/ui";
import { ReminderComposer } from "./ReminderComposer";

export interface InvoiceEmailSelection { id: string; kind: EmailKind }
export function SessionPaymentActions({ inquiryId, onInvoice, showToast }: {
  inquiryId: number; onInvoice: (selection: InvoiceEmailSelection) => void; showToast: (message: string, ok?: boolean) => void;
}) {
  const [invoices, setInvoices] = useState<InvoiceSummary[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    invoicesApi.list().then(result => {
      if (active) setInvoices(result.invoices.filter(invoice => invoice.inquiryId === inquiryId && invoice.status !== "void"));
    }).catch(failure => { if (active) { console.error("[reminders] Invoice lookup failed", failure); setError(errorMessage(failure)); } });
    return () => { active = false; };
  }, [inquiryId]);
  if (error) return <Notice tone="red">{error}</Notice>;
  if (!invoices) return <p role="status">Checking this session’s invoices…</p>;
  if (!invoices.length) return <div className="space-y-4">
    <p className="text-sm" style={{ color: C.admin.inkSoft }}>No native invoice is linked to this session. Review this payment check-in against your external invoice before sending.</p>
    <ReminderComposer inquiryId={inquiryId} type="payment" showToast={showToast} />
  </div>;
  return <div className="space-y-3">{invoices.map(invoice => <div key={invoice.id} className="rounded-xl p-3 space-y-2" style={{ background: C.admin.inset }}>
    <p className="text-sm font-bold">Invoice #{invoice.number} · {invoice.status} · ${(invoice.outstandingCents / 100).toFixed(2)} outstanding</p>
    {invoice.pendingReports > 0 ? <Link href={`/admin/invoices/${invoice.id}`} className="underline">Review reported payment before emailing</Link>
      : invoice.status === "draft" || invoice.scheduleProblem ? <Link href={`/admin/invoices/${invoice.id}`} className="underline">Review invoice</Link>
      : <Button onClick={() => onInvoice({ id: invoice.id, kind: invoice.outstandingCents > 0 ? "reminder" : "receipt" })}>{invoice.outstandingCents > 0 ? "Open payment reminder" : "Open payment receipt"}</Button>}
  </div>)}</div>;
}
