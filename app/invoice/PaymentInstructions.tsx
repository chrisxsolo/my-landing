"use client";
// How to pay: the amount due now and the studio's Zelle or Venmo details,
// each with a copy button. Nothing here takes a payment or reports one: the
// client pays in their own app and the studio confirms it by hand.

import { useState } from "react";
import { G } from "@/lib/portalTheme";
import { formatCents } from "@/lib/invoices/money";
import type { PaymentInstructions as Instructions, PaymentMethodInstructions } from "@/lib/invoices/settings";

interface Props {
  instructions: Instructions;
  amountCents: number;
  invoiceNumber: number;
  businessName: string;
}

function CopyRow({ label, value, copyValue = value }: { label: string; value: string; copyValue?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(copyValue).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }, () => undefined);
  };
  return (
    <div className="flex items-center justify-between gap-3 py-3" style={{ borderTop: `1px dashed ${G.borderStrong}` }}>
      <div className="min-w-0">
        <p className="gp-mono">{label}</p>
        <p className="mt-1 break-all text-base" style={{ color: G.ink, fontFamily: G.mono }}>{value}</p>
      </div>
      <button type="button" onClick={copy} aria-label={`Copy ${label.toLowerCase()}`}
        className="shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors"
        style={copied ? { background: G.greenBg, color: G.green, border: `1px solid ${G.greenBorder}` } : { background: G.inset, color: G.ink, border: `1px solid ${G.borderStrong}` }}>
        <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
      </button>
    </div>
  );
}

function MethodDetails({ method, amountCents, invoiceNumber }: { method: PaymentMethodInstructions; amountCents: number; invoiceNumber: number }) {
  return (
    <div>
      <p className="pb-3 text-sm" style={{ color: G.inkSoft }}>
        Send to <strong style={{ color: G.ink }}>{method.recipientName}</strong>. Check the name matches before you send.
      </p>
      <CopyRow label={method.method === "zelle" ? "Zelle to" : "Venmo username"} value={method.handle} />
      <CopyRow label="Amount" value={formatCents(amountCents)} copyValue={(amountCents / 100).toFixed(2)} />
      <CopyRow label="Payment note" value={`Invoice #${invoiceNumber}`} />
      {method.link && (
        <a href={method.link} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex rounded-full px-5 py-2.5 text-sm font-semibold"
          style={{ background: G.dark, color: G.paperText }}>
          Open {method.label}
        </a>
      )}
      {method.qrUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- a QR code the studio hosts anywhere; the image loader only serves Supabase
        <img src={method.qrUrl} alt={`${method.label} QR code for ${method.recipientName}`} width={168} height={168} referrerPolicy="no-referrer"
          className="mt-4 rounded-xl" style={{ border: `1px solid ${G.border}` }} />
      )}
    </div>
  );
}

export function PaymentInstructions({ instructions, amountCents, invoiceNumber, businessName }: Props) {
  const [selected, setSelected] = useState(instructions.methods[0]?.method ?? null);
  const method = instructions.methods.find((entry) => entry.method === selected) ?? instructions.methods[0];
  if (!method) {
    return <p className="text-sm" style={{ color: G.inkSoft }}>Payment details are on their way. {businessName} will send them to you directly.</p>;
  }
  return (
    <div>
      {instructions.methods.length > 1 && (
        <div role="tablist" aria-label="Payment method" className="mb-4 inline-flex rounded-full p-1" style={{ background: G.inset, border: `1px solid ${G.insetBorder}` }}>
          {instructions.methods.map((entry) => (
            <button key={entry.method} type="button" role="tab" aria-selected={entry.method === method.method} onClick={() => setSelected(entry.method)}
              className="rounded-full px-5 py-1.5 text-sm font-semibold transition-colors"
              style={entry.method === method.method ? { background: G.dark, color: G.paperText } : { color: G.inkSoft }}>
              {entry.label}
            </button>
          ))}
        </div>
      )}
      <MethodDetails method={method} amountCents={amountCents} invoiceNumber={invoiceNumber} />
      <div className="mt-5 space-y-2 text-sm" style={{ color: G.inkSoft }}>
        {instructions.reference && <p>{instructions.reference}</p>}
        {instructions.note && <p>{instructions.note}</p>}
        <p>
          You pay in your own {instructions.methods.map((entry) => entry.label).join(" or ")} app; this page does not take or track payments.
          {" "}{businessName} confirms each payment once it arrives, and this invoice updates then.
        </p>
      </div>
    </div>
  );
}
