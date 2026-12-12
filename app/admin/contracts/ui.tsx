"use client";
import { PT, dateForDisplay } from "@/lib/pacific";
// What the Contracts screens need beyond the Invoices building blocks: the
// contract status chip, an on/off switch, a ticked option, a yes/no dialog
// and the two ways a time is written.

import { useId, type ReactNode } from "react";
import { T } from "@/app/admin/adminTheme";
import { CONTRACT_STATUS_LABELS, type ContractDisplayStatus } from "@/lib/contracts/constants";
import { Button, Dialog, TONES } from "../invoices/ui";

type Tone = keyof typeof TONES;

const STATUS_TONES: Record<ContractDisplayStatus, Tone> = {
  draft: "neutral", sent: "blue", viewed: "violet", partially_signed: "amber", signed: "green",
  declined: "red", expired: "red", void: "neutral", superseded: "neutral",
};

export function ContractStatusChip({ status }: { status: ContractDisplayStatus }) {
  const tone = TONES[STATUS_TONES[status]];
  return (
    <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em] whitespace-nowrap"
      style={{ color: tone.color, background: tone.bg, border: `1px solid ${tone.border}`, textDecoration: status === "void" ? "line-through" : undefined }}>
      {CONTRACT_STATUS_LABELS[status]}
    </span>
  );
}

/** An on/off switch that says which way it is set in words, not only in colour. */
export function Switch({ id, checked, onChange, onLabel, offLabel }: { id?: string; checked: boolean; onChange: (next: boolean) => void; onLabel: string; offLabel: string }) {
  return (
    <button id={id} type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
      className="rounded-full px-4 py-1.5 text-sm font-semibold"
      style={checked ? { background: T.greenBg, color: T.green, border: `1px solid ${T.greenBorder}` } : { background: T.inset, color: T.inkFaint, border: `1px solid ${T.border}` }}>
      {checked ? `✓ ${onLabel}` : offLabel}
    </button>
  );
}

export function CheckboxField({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (next: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-start gap-2">
      <input id={id} type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-1 h-4 w-4 shrink-0" style={{ accentColor: T.action }} />
      <label htmlFor={id} className="text-sm" style={{ color: T.ink }}>
        {label}
        {hint && <span className="block text-xs" style={{ color: T.inkFaint }}>{hint}</span>}
      </label>
    </div>
  );
}

/** Asks before something that cannot be taken back, with room to say what it does. */
export function ConfirmDialog({ title, confirmLabel, danger = false, onConfirm, onClose, children }: {
  title: string; confirmLabel: string; danger?: boolean; onConfirm: () => void; onClose: () => void; children: ReactNode;
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="space-y-4">
        <div className="space-y-2 text-sm" style={{ color: T.inkSoft }}>{children}</div>
        <div className="flex justify-end gap-2">
          <Button kind="quiet" onClick={onClose}>Cancel</Button>
          <Button kind={danger ? "danger" : "primary"} onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      </div>
    </Dialog>
  );
}

export const linkButtonClass = "rounded-full px-4 py-2 text-sm font-semibold";
export const linkButtonStyle = { background: T.inset, color: T.ink, border: `1px solid ${T.borderStrong}` } as const;

/** What an empty table cell or a time that has not happened reads as. */
export const NONE = "-";

/** "Dec 9, 2026", or a dash when there is no date. */
export function shortDate(iso: string | null): string {
  return iso ? dateForDisplay(iso).toLocaleDateString("en-US", { timeZone: PT, month: "short", day: "numeric", year: "numeric" }) : NONE;
}

/** "Dec 9, 2026, 4:05 PM", or a dash when it has not happened. */
export function dateTime(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString("en-US", { timeZone: PT, month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : NONE;
}
