"use client";
// Record a payment the photographer has verified in Zelle, Venmo or in hand.
// One key is made when the dialog opens and sent with every attempt, so a
// double click or a retry can only ever create one ledger row. When the
// dialog was opened from a client's payment report, the report's own id is
// that key: however often it is reviewed, it can lead to one ledger row only.

import { useState } from "react";
import { T } from "@/app/admin/adminTheme";
import { INVOICE_PAYMENT_METHODS, LEDGER_METHOD_FOR } from "@/lib/invoices/constants";
import { formatLongDate } from "@/lib/invoices/document";
import { formatCents, parseMoneyToCents } from "@/lib/invoices/money";
import type { InvoicePaymentReportRow, RecordPaymentInput } from "@/lib/invoices/types";
import { errorMessage, InvoiceApiError, invoicesApi, type PaymentResponse } from "./invoicesApi";
import { Button, DateField, Dialog, Field, inputClass, inputStyle, MoneyInput, Notice, TextField } from "./ui";

type Method = RecordPaymentInput["method"];
type Recorded = Extract<PaymentResponse, { paymentId: number }>;
type Hold =
  | { kind: "duplicate"; matches: Extract<PaymentResponse, { outcome: "possible_duplicate" }>["matches"] }
  | { kind: "overpayment" }
  | null;

interface Props {
  invoiceId: string;
  invoiceNumber: number;
  suggestedCents: number;
  outstandingCents: number;
  today: string;
  /** The client's report being reviewed, when there is one: its method and amount are the starting values, never the answer. */
  report?: InvoicePaymentReportRow | null;
  onClose: () => void;
  onRecorded: (result: Recorded) => void;
}

function HoldNotice({ hold, busy, onConfirm }: { hold: Exclude<Hold, null>; busy: boolean; onConfirm: () => void }) {
  return (
    <Notice tone="amber">
      {hold.kind === "overpayment" ? <p>That is more than the outstanding balance. Record it anyway only if the client really paid extra.</p> : (
        <>
          <p>This looks like a payment already in the ledger:</p>
          <ul className="mt-1 text-xs" style={{ fontFamily: T.mono }}>
            {hold.matches.map((match) => <li key={match.id}>{formatCents(match.amount_cents)} · {match.method} · {formatLongDate(match.paid_at)} · {match.client_name}</li>)}
          </ul>
          <p className="mt-1">Record it only if it is a separate payment.</p>
        </>
      )}
      <Button small kind="primary" className="mt-2" disabled={busy} onClick={onConfirm}>Record it anyway</Button>
    </Notice>
  );
}

export function RecordPaymentDialog({ invoiceId, invoiceNumber, suggestedCents, outstandingCents, today, report = null, onClose, onRecorded }: Props) {
  const [key] = useState(() => report?.id ?? crypto.randomUUID());
  const [cents, setCents] = useState(suggestedCents);
  const [method, setMethod] = useState<Method>(report ? LEDGER_METHOD_FOR[report.method] : "Zelle");
  const [receivedOn, setReceivedOn] = useState(today);
  const [reference, setReference] = useState(report?.reference ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hold, setHold] = useState<Hold>(null);
  const [confirmed, setConfirmed] = useState({ duplicate: false, overpayment: false });

  async function submit(flags = confirmed) {
    setBusy(true);
    setError(null);
    try {
      const result = await invoicesApi.recordPayment(invoiceId, {
        idempotency_key: key, amount: (cents / 100).toFixed(2), method, received_on: receivedOn, reference, note,
        confirm_duplicate: flags.duplicate, allow_overpayment: flags.overpayment,
      }, report?.id ?? null);
      if (result.outcome === "possible_duplicate") setHold({ kind: "duplicate", matches: result.matches });
      else onRecorded(result);
    } catch (failure) {
      if (failure instanceof InvoiceApiError && failure.code === "invoice_overpayment") setHold({ kind: "overpayment" });
      else setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function confirmHold() {
    const flags = { duplicate: confirmed.duplicate || hold?.kind === "duplicate", overpayment: confirmed.overpayment || hold?.kind === "overpayment" };
    setConfirmed(flags);
    setHold(null);
    void submit(flags);
  }

  const valid = cents > 0 && parseMoneyToCents((cents / 100).toFixed(2)) !== null && !!receivedOn && receivedOn <= today;
  return (
    <Dialog title={`Record a payment on #${invoiceNumber}`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm" style={{ color: T.inkSoft }}>
          Record only money you have seen arrive. Outstanding: <strong style={{ color: T.ink }}>{formatCents(outstandingCents)}</strong>.
        </p>
        {report && (
          <Notice tone="amber">
            The client reported {formatCents(report.amount_cents)} by {LEDGER_METHOD_FOR[report.method]}{report.payer_name ? `, paid under the name “${report.payer_name}”` : ""}.
            That is their word only. Find the transfer in your own account first, and record the amount that actually arrived.
          </Notice>
        )}
        {error && <Notice tone="red">{error}</Notice>}
        {hold && <HoldNotice hold={hold} busy={busy} onConfirm={confirmHold} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount received">{(id) => <MoneyInput id={id} cents={cents} onChange={setCents} />}</Field>
          <Field label="Method">
            {(id) => (
              <select id={id} value={method} onChange={(event) => setMethod(event.target.value as Method)} className={inputClass} style={{ ...inputStyle, colorScheme: "dark" }}>
                {INVOICE_PAYMENT_METHODS.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            )}
          </Field>
          <DateField label="Date received" value={receivedOn} onChange={(value) => setReceivedOn(value ?? "")} hint={receivedOn > today ? "This date is in the future." : undefined} />
          <TextField label="Reference" value={reference} onChange={setReference} placeholder="Confirmation number or note" />
        </div>
        <TextField label="Internal note" value={note} onChange={setNote} hint="Kept in the ledger. Not shown to the client." />
        <div className="flex justify-end gap-2">
          <Button kind="quiet" onClick={onClose}>Cancel</Button>
          <Button kind="primary" disabled={!valid || busy || hold !== null} onClick={() => submit()}>{busy ? "Recording…" : `Record ${formatCents(cents)}`}</Button>
        </div>
      </div>
    </Dialog>
  );
}
