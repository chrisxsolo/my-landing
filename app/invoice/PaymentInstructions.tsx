"use client";
// How to pay: the studio's Zelle or Venmo details for the amount due, each
// with a copy button. Nothing here takes a payment or reports one: choosing a
// method, copying a detail and opening Venmo are all read-only.

import { useId, useState } from "react";
import { G } from "@/lib/portalTheme";
import type { ClientPaymentMethod } from "@/lib/invoices/constants";
import { formatCents } from "@/lib/invoices/money";
import type { PaymentMethodInstructions } from "@/lib/invoices/settings";

type CopyState = "idle" | "copied" | "failed";

const COPY_STYLES: Record<CopyState, React.CSSProperties> = {
  idle: { background: G.inset, color: G.ink, border: `1px solid ${G.borderStrong}` },
  copied: { background: G.greenBg, color: G.green, border: `1px solid ${G.greenBorder}` },
  failed: { background: G.redBg, color: G.red, border: `1px solid ${G.redBorder}` },
};

interface CopyRowProps {
  label: string;
  value: string;
  /** What lands on the clipboard, when it differs from what is shown. */
  copyValue?: string;
  /** What the button is called for a screen reader, when the label alone would not say it. */
  copyName?: string;
}

function CopyRow({ label, value, copyValue = value, copyName = label }: CopyRowProps) {
  const [state, setState] = useState<CopyState>("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(copyValue);
      setState("copied");
      window.setTimeout(() => setState("idle"), 1800);
    } catch {
      // No clipboard here: say so and leave the value on screen to be selected by hand.
      setState("failed");
    }
  };
  return (
    <div className="py-3" style={{ borderTop: `1px dashed ${G.borderStrong}` }}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold" style={{ color: G.inkSoft }}>{label}</p>
          <p className="mt-1 break-all text-base" style={{ color: G.ink, fontFamily: G.mono, userSelect: "all" }}>{value}</p>
        </div>
        <button type="button" onClick={copy} aria-label={`Copy ${copyName}`}
          className="min-h-[44px] min-w-[64px] shrink-0 rounded-full px-3 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{ ...COPY_STYLES[state], outlineColor: G.accent }}>
          {state === "copied" ? "Copied" : "Copy"}
        </button>
      </div>
      <p role="status" aria-live="polite" className="min-h-[1rem] text-xs" style={{ color: state === "failed" ? G.red : G.green }}>
        {state === "copied" ? `${label} copied.` : state === "failed" ? "Could not copy on this device. Select the text above to copy it by hand." : ""}
      </p>
    </div>
  );
}

interface PickerProps {
  methods: readonly PaymentMethodInstructions[];
  selected: ClientPaymentMethod;
  onSelect: (method: ClientPaymentMethod) => void;
  legend: string;
}

/** One labelled radio per method: arrow keys, Space and screen readers all work without any extra wiring. */
export function MethodPicker({ methods, selected, onSelect, legend }: PickerProps) {
  const name = useId();
  return (
    <fieldset className="mb-4">
      <legend className="mb-2 text-xs font-semibold" style={{ color: G.inkSoft }}>{legend}</legend>
      <div className="inline-flex flex-wrap gap-2">
        {methods.map((entry) => {
          const active = entry.method === selected;
          return (
            <label key={entry.method} className="inline-flex min-h-[44px] cursor-pointer items-center rounded-full px-5 text-sm font-semibold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
              style={active ? { background: G.dark, color: G.paperText, border: `1px solid ${G.dark}`, outlineColor: G.accent } : { background: G.panel, color: G.inkSoft, border: `1px solid ${G.borderStrong}`, outlineColor: G.accent }}>
              <input type="radio" className="sr-only" name={name} value={entry.method} checked={active} onChange={() => onSelect(entry.method)} />
              {entry.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

interface DetailsProps {
  method: PaymentMethodInstructions;
  amountCents: number;
  invoiceNumber: number;
  /** False in a preview: the link out to the payment app is shown but cannot be followed. */
  linksEnabled: boolean;
}

function AppLink({ method, enabled }: { method: PaymentMethodInstructions; enabled: boolean }) {
  if (!method.link) {
    return <p className="mt-3 text-sm" style={{ color: G.inkSoft }}>Zelle has no payment link. Open your bank&rsquo;s app, choose Zelle, and send to the details above.</p>;
  }
  if (!enabled) {
    return <p className="mt-3 text-sm" style={{ color: G.inkSoft }}>Open {method.label} (off in preview)</p>;
  }
  return (
    <a href={method.link} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="gp-btn mt-3">
      Open {method.label}<span className="sr-only"> (opens in a new tab; it does not report your payment)</span>
    </a>
  );
}

/** The recipient, amount and payment note for one method. */
export function MethodDetails({ method, amountCents, invoiceNumber, linksEnabled }: DetailsProps) {
  return (
    <div>
      <p className="pb-3 text-sm" style={{ color: G.inkSoft }}>
        Send to <strong style={{ color: G.ink }}>{method.recipientName}</strong>. Check the name matches before you send.
      </p>
      {method.method === "zelle"
        ? <CopyRow label="Zelle to" value={method.handle} copyName="Zelle email or phone" />
        : <CopyRow label="Venmo username" value={method.handle} copyName="Venmo username" />}
      <CopyRow label="Amount" value={formatCents(amountCents)} copyValue={(amountCents / 100).toFixed(2)} copyName="amount" />
      <CopyRow label="Payment note" value={`Invoice #${invoiceNumber}`} copyName="payment note" />
      <AppLink method={method} enabled={linksEnabled} />
      {method.qrUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- a QR code the studio hosts anywhere; the image loader only serves Supabase
        <img src={method.qrUrl} alt={`${method.label} QR code for ${method.recipientName}`} width={168} height={168} referrerPolicy="no-referrer"
          className="mt-4 block rounded-xl" style={{ border: `1px solid ${G.border}` }} />
      )}
    </div>
  );
}
