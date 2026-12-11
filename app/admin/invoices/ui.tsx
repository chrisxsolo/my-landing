"use client";
// Small Darkroom-themed building blocks for the Invoices screens: buttons,
// labelled inputs, a money input that only ever hands back whole cents, a
// status chip and a dialog.

import { useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { T, editorPaperStyle } from "./editorTheme";
import { InvoiceLightTheme } from "./InvoiceWorkspace";
import { INVOICE_STATUS_LABELS, type InvoiceDisplayStatus } from "@/lib/invoices/constants";
import { parseMoneyToCents } from "@/lib/invoices/money";

type Tone = "green" | "red" | "amber" | "blue" | "violet" | "neutral";

export const TONES: Record<Tone, { color: string; bg: string; border: string }> = {
  green: { color: T.green, bg: T.greenBg, border: T.greenBorder },
  red: { color: T.red, bg: T.redBg, border: T.redBorder },
  amber: { color: T.amber, bg: T.amberBg, border: T.amberBorder },
  blue: { color: T.blue, bg: T.blueBg, border: T.blueBorder },
  violet: { color: T.violet, bg: T.violetBg, border: T.violetBorder },
  neutral: { color: T.inkSoft, bg: T.neutralBg, border: T.border },
};

const STATUS_TONES: Record<InvoiceDisplayStatus, Tone> = {
  draft: "neutral", sent: "blue", viewed: "violet", partially_paid: "amber", paid: "green", overdue: "red", void: "neutral",
};

export function StatusChip({ status }: { status: InvoiceDisplayStatus }) {
  const light = useContext(InvoiceLightTheme);
  const tone = TONES[STATUS_TONES[status]];
  return (
    <span className={`inline-flex items-center rounded-full font-bold uppercase whitespace-nowrap ${light ? "px-4 py-2 text-sm tracking-wide" : "px-2.5 py-0.5 text-[11px] tracking-[0.08em]"}`}
      style={{ color: tone.color, background: tone.bg, border: `1px solid ${light ? "transparent" : tone.border}`, textDecoration: status === "void" ? "line-through" : undefined }}>
      {light && (status === "sent" || status === "viewed") ? "Unpaid" : INVOICE_STATUS_LABELS[status]}
    </span>
  );
}

type ButtonKind = "primary" | "ghost" | "danger" | "quiet";

const BUTTON_STYLES: Record<ButtonKind, React.CSSProperties> = {
  primary: { background: T.action, color: T.actionText, boxShadow: T.glow, border: "1px solid transparent" },
  ghost: { background: T.inset, color: T.ink, border: `1px solid ${T.borderStrong}` },
  danger: { background: T.redBg, color: T.red, border: `1px solid ${T.redBorder}` },
  quiet: { background: "transparent", color: T.inkSoft, border: "1px solid transparent" },
};

export function Button({ kind = "ghost", small = false, className = "", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: ButtonKind; small?: boolean }) {
  return (
    <button type="button" {...props}
      className={`rounded-full font-semibold transition-opacity disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-90 ${small ? "px-3 py-1 text-xs" : "px-4 py-2 text-sm"} ${className}`}
      style={{ ...BUTTON_STYLES[kind], borderRadius: "var(--invoice-input-radius, 9999px)", ...props.style }} />
  );
}

export function Panel({ children, className = "", tone }: { children: ReactNode; className?: string; tone?: Tone }) {
  return (
    <section className={`rounded-2xl p-4 md:p-5 ${className}`}
      style={{ color: T.ink, background: T.panel, border: `1px solid ${tone ? TONES[tone].border : T.border}`, boxShadow: T.shadow }}>
      {children}
    </section>
  );
}

export function PanelTitle({ kicker, title, right }: { kicker?: string; title: string; right?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        {kicker && <p className="mb-1 text-[10px] font-black uppercase tracking-[0.18em]" style={{ color: T.amber }}>{kicker}</p>}
        <h3 className="text-lg leading-tight" style={{ color: T.ink, fontFamily: T.display }}>{title}</h3>
      </div>
      {right}
    </div>
  );
}

export const inputStyle: React.CSSProperties = { borderRadius: "var(--invoice-input-radius, 0.75rem)", background: T.inset, border: `1px solid ${T.border}`, color: T.ink };
export const inputClass = "w-full rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-amber-500/60 placeholder:opacity-40";

export function Field({ label, hint, children, className = "" }: { label: string; hint?: string; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-[11px] font-bold uppercase tracking-[0.1em]" style={{ color: T.inkFaint }}>{label}</label>
      {children(id)}
      {hint && <p className="mt-1 text-xs" style={{ color: T.inkFaint }}>{hint}</p>}
    </div>
  );
}

export function TextField({ label, value, onChange, hint, className, type = "text", placeholder, readOnly = false }: {
  label: string; value: string; onChange: (value: string) => void; hint?: string; className?: string; type?: string; placeholder?: string; readOnly?: boolean;
}) {
  return (
    <Field label={label} hint={hint} className={className}>
      {(id) => <input id={id} type={type} value={value} placeholder={placeholder} readOnly={readOnly} onChange={(event) => onChange(event.target.value)} className={inputClass}
        style={readOnly ? { ...inputStyle, opacity: 0.7 } : inputStyle} />}
    </Field>
  );
}

/** A date input that reads and writes YYYY-MM-DD, or null when cleared. */
export function DateField({ label, value, onChange, hint, className }: {
  label: string; value: string | null; onChange: (value: string | null) => void; hint?: string; className?: string;
}) {
  return (
    <Field label={label} hint={hint} className={className}>
      {(id) => <input id={id} type="date" value={value ?? ""} onChange={(event) => onChange(event.target.value || null)} className={inputClass} style={{ ...inputStyle, colorScheme: "var(--invoice-color-scheme, light)" }} />}
    </Field>
  );
}

const centsToText = (cents: number) => (cents === 0 ? "" : (cents / 100).toFixed(2));

/**
 * Money as a person types it, handed back as whole cents. What was typed is
 * kept until the field is left; an amount that cannot be read is outlined
 * and never passed on.
 */
export function MoneyInput({ cents, onChange, ariaLabel, id, className = "" }: {
  cents: number; onChange: (cents: number) => void; ariaLabel?: string; id?: string; className?: string;
}) {
  const [text, setText] = useState(centsToText(cents));
  const [seen, setSeen] = useState(cents);
  if (cents !== seen) {
    setSeen(cents);
    setText(centsToText(cents));
  }
  const parsed = text.trim() === "" ? 0 : parseMoneyToCents(text);
  const commit = () => {
    if (parsed === null) return;
    setText(centsToText(parsed));
    if (parsed !== cents) onChange(parsed);
  };
  return (
    <div className={`relative ${className}`}>
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm" style={{ color: T.inkFaint }}>$</span>
      <input id={id} aria-label={ariaLabel} inputMode="decimal" value={text} placeholder="0.00" aria-invalid={parsed === null}
        onChange={(event) => setText(event.target.value)} onBlur={commit}
        onKeyDown={(event) => { if (event.key === "Enter") commit(); }}
        className={`${inputClass} pl-6 text-right tabular-nums`}
        style={{ ...inputStyle, fontFamily: T.mono, borderColor: parsed === null ? T.red : T.border }} />
    </div>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Keeps Tab inside the dialog: past the last control it returns to the first, and back again. */
function keepTabInside(event: KeyboardEvent, panel: HTMLElement) {
  const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
  if (!items.length) return;
  const [first, last] = [items[0], items[items.length - 1]];
  const active = document.activeElement;
  // The panel itself holds the focus just after opening: from there Tab enters the dialog, either way round.
  const outside = !panel.contains(active) || active === panel;
  if (event.shiftKey && (active === first || outside)) { event.preventDefault(); last.focus(); }
  if (!event.shiftKey && (active === last || outside)) { event.preventDefault(); first.focus(); }
}

export function Dialog({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const light = useContext(InvoiceLightTheme);
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  // Read while rendering, before a field inside takes the focus for itself.
  const [opener] = useState(() => (typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null));
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab" && panel.current) keepTabInside(event, panel.current);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Focus moves into the dialog when it opens and back to whatever opened it when it closes.
  useEffect(() => {
    if (panel.current && !panel.current.contains(document.activeElement)) panel.current.focus();
    return () => opener?.focus();
  }, [opener]);
  // On the body, not in place: the admin's animated content area keeps a
  // transform, which would pin a fixed overlay to the page instead of the screen.
  return createPortal(
    <div data-admin-theme={light ? "light" : "studio"} className="fixed inset-0 z-[70] flex items-end justify-center p-0 sm:items-center sm:p-4" data-invoice-theme={light ? "light" : undefined} style={{ ...(light ? editorPaperStyle : {}), background: T.scrim, color: T.ink }} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}
        className={`max-h-[92vh] w-full overflow-y-auto rounded-t-2xl p-5 outline-none sm:rounded-2xl ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`}
        style={{ background: T.panelSolid, border: `1px solid ${T.borderStrong}`, boxShadow: T.shadowHover }}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-xl leading-tight" style={{ color: T.ink, fontFamily: T.display }}>{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg leading-none" style={{ color: T.inkSoft }}>×</button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Notice({ tone, children }: { tone: Tone; children: ReactNode }) {
  const colors = TONES[tone];
  return <div className="rounded-xl px-3 py-2 text-sm" style={{ background: colors.bg, border: `1px solid ${colors.border}`, color: T.ink }}>{children}</div>;
}
