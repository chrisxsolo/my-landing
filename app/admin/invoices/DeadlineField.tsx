"use client";
import { PT } from "@/lib/pacific";
// A deadline: a date field whose calendar button offers the usual choices
// first (in 3, 4, 6, 7 or 14 days) and the calendar second. Picking one
// writes that date into this field and nothing else; the date is worked out
// on the studio's calendar at the moment it is picked.

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import styles from "./invoiceWorkspace.module.css";
import { InvoiceCalendar } from "./InvoiceCalendar";
import { T } from "./editorTheme";
import { businessToday, deadlineInDays, deadlinePresets, formatDeadlineDate, MAX_CUSTOM_DEADLINE_DAYS, parseCustomDays } from "@/lib/invoices/deadlinePresets";
import { inputClass, inputStyle } from "./ui";

const TODAY_REFRESH_MS = 20_000;
const POPOVER_WIDTH_PX = 272;
/** Room the open list needs; with less than this below the field it opens upward. */
const POPOVER_HEIGHT_PX = 380;
const ITEM = "data-deadline-item";
const itemClass = "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm outline-none hover:bg-black/5 focus-visible:ring-1 focus-visible:ring-amber-500/60";

interface Props {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  hint?: string;
  className?: string;
  /** No visible label: the label is read out instead. For a field inside a row that already says what it is. */
  bare?: boolean;
  calendar?: boolean;
}

function CalendarIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
      <rect x="2" y="3" width="12" height="11" rx="2" />
      <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
    </svg>
  );
}

/** The studio's date, kept current while the choices are showing so a date beside a choice is never yesterday's. */
function useBusinessToday(): string {
  const [today, setToday] = useState(() => businessToday());
  useEffect(() => {
    const timer = setInterval(() => setToday(businessToday()), TODAY_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
  return today;
}

function moveFocus(event: ReactKeyboardEvent<HTMLDivElement>) {
  const moves: Record<string, (at: number, count: number) => number> = {
    ArrowDown: (at, count) => (at + 1) % count,
    ArrowUp: (at, count) => (at - 1 + count) % count,
    Home: () => 0,
    End: (_, count) => count - 1,
  };
  const move = moves[event.key];
  // Home and End belong to the caret while typing a number of days.
  const typing = event.target instanceof HTMLInputElement && (event.key === "Home" || event.key === "End");
  if (!move || typing) return;
  const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(`[${ITEM}]:not(:disabled)`)).filter(item => !item.closest("details:not([open])"));
  if (!items.length) return;
  event.preventDefault();
  items[move(items.indexOf(document.activeElement as HTMLElement), items.length)].focus();
}

function CustomDays({ onPick }: { onPick: (days: number) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const days = parseCustomDays(text);
  const invalid = text.trim() !== "" && days === null;
  return (
    <form className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm" onSubmit={(event) => { event.preventDefault(); if (days !== null) onPick(days); }}>
      <label htmlFor={id} style={{ color: T.inkSoft }}>In</label>
      <input id={id} {...{ [ITEM]: "" }} inputMode="numeric" value={text} placeholder="10" aria-label="Number of days from today"
        aria-invalid={invalid} aria-describedby={invalid ? `${id}-range` : undefined} onChange={(event) => setText(event.target.value)}
        className="w-14 rounded-md px-2 py-1 text-center text-sm tabular-nums outline-none focus:ring-1 focus:ring-amber-500/60"
        style={{ ...inputStyle, borderColor: invalid ? T.red : T.border }} />
      <span style={{ color: T.inkSoft }}>days</span>
      <button type="submit" {...{ [ITEM]: "" }} disabled={days === null}
        className="ml-auto rounded-full px-4 py-1.5 text-xs font-semibold disabled:opacity-40" style={{ background: T.inset, border: `1px solid ${T.borderStrong}`, color: T.ink }}>
        Set
      </button>
      {invalid && <p id={`${id}-range`} role="alert" className="w-full text-xs" style={{ color: T.red }}>Enter a whole number from 1 to {MAX_CUSTOM_DEADLINE_DAYS}.</p>}
    </form>
  );
}

interface PopoverProps {
  id: string;
  label: string;
  hasValue: boolean;
  alignLeft: boolean;
  /** Opens upward, for a field near the bottom of the screen. */
  above: boolean;
  onPickDays: (days: number) => void;
  onChooseDate: () => void;
  onClear: () => void;
  calendar?: boolean;
  value: string | null;
  onPickDate: (date: string) => void;
}

function QuickDates({ id, label, hasValue, alignLeft, above, onPickDays, onChooseDate, onClear, calendar, value, onPickDate }: PopoverProps) {
  const today = useBusinessToday();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = calendar ? ref.current?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? ref.current?.querySelector<HTMLElement>('[aria-label="Previous month"]') : ref.current?.querySelector<HTMLElement>(`[${ITEM}]`);
    target?.focus();
    ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [calendar]);
  return (
    <div ref={ref} id={id} role="dialog" aria-label={`${label}: quick dates`} onKeyDown={moveFocus}
      className={`absolute z-30 max-w-[calc(100vw-2rem)] rounded-xl p-1.5 ${above ? "bottom-full mb-1" : "top-full mt-1"} ${alignLeft ? "left-0" : "right-0"}`}
      style={{ borderRadius: calendar ? 0 : undefined, width: calendar ? 310 : POPOVER_WIDTH_PX, background: T.panelSolid, border: `1px solid ${T.borderStrong}`, boxShadow: T.shadowHover, color: T.ink }}>
      {calendar && <InvoiceCalendar value={value} today={today} onPick={onPickDate} />}
      <details open={!calendar}><summary className={calendar ? "cursor-pointer px-4 py-2 text-sm" : "hidden"}>Quick dates</summary>
      {deadlinePresets(today).map((preset) => (
        <button key={preset.days} type="button" {...{ [ITEM]: "" }} className={itemClass} onClick={() => onPickDays(preset.days)}>
          <span>{preset.label}</span>
          <span className="text-xs tabular-nums" style={{ color: T.inkSoft }}>{formatDeadlineDate(preset.date, today)}</span>
        </button>
      ))}
      <CustomDays onPick={onPickDays} />
      <div className="my-1" style={{ borderTop: `1px solid ${T.border}` }} />
      {!calendar && <button type="button" {...{ [ITEM]: "" }} className={itemClass} onClick={onChooseDate}>Choose a date…</button>}
      {hasValue && <button type="button" {...{ [ITEM]: "" }} className={itemClass} style={{ color: T.inkSoft }} onClick={onClear}>No deadline</button>}
      </details>
    </div>
  );
}

/** Closes when a click or the keyboard focus lands outside `wrapper`. */
function useDismiss(open: boolean, wrapper: RefObject<HTMLDivElement | null>, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => { if (!wrapper.current?.contains(event.target as Node)) close(); };
    document.addEventListener("mousedown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open, wrapper, close]);
}

export function DeadlineField({ label, value, onChange, hint, className = "", bare = false, calendar = false }: Props) {
  const inputId = useId();
  const popoverId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ alignLeft: false, above: false });
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, wrapper, close);

  const toggle = () => {
    const box = wrapper.current?.getBoundingClientRect();
    if (box) setPlace({ alignLeft: calendar ? box.left + 310 < window.innerWidth - 8 : box.right < POPOVER_WIDTH_PX + 8, above: window.innerHeight - box.bottom < POPOVER_HEIGHT_PX && box.top > POPOVER_HEIGHT_PX });
    setOpen((was) => !was);
  };
  const finish = (next?: string | null) => {
    setOpen(false);
    trigger.current?.focus();
    if (next !== undefined && next !== value) onChange(next);
  };
  const chooseDate = () => {
    setOpen(false);
    input.current?.focus();
    // Opening the browser's own calendar is a nicety; where a browser refuses, the focused field is still there to type in.
    try { input.current?.showPicker?.(); } catch { /* the field keeps the focus */ }
  };

  return (
    <div className={className}>
      {!bare && <label htmlFor={inputId} className="mb-1 block text-[11px] font-bold uppercase tracking-[0.1em]" style={{ color: T.inkFaint }}>{label}</label>}
      <div ref={wrapper} className={`relative flex items-stretch ${calendar ? "" : "gap-1"}`} onKeyDown={(event) => { if (open && event.key === "Escape") { event.stopPropagation(); finish(); } }}>
        <input ref={input} id={inputId} aria-label={bare ? label : undefined} type="date" value={value ?? ""} onChange={(event) => onChange(event.target.value || null)}
          className={`${inputClass} ${calendar ? styles.calendarInput : ""} min-w-0 [&::-webkit-calendar-picker-indicator]:hidden`} style={{ ...inputStyle, colorScheme: "var(--invoice-color-scheme, light)", ...(calendar ? { padding: "14px 20px", borderRight: "none" } : {}) }} />
        {calendar && <span aria-hidden="true" className={styles.dateValue}>{value ? new Date(`${value}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: PT }) : "Select a date"}</span>}
        <button data-date-trigger ref={trigger} type="button" aria-label={`Quick dates for ${label}`} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? popoverId : undefined}
          onClick={toggle} className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg px-2.5 outline-none focus-visible:ring-1 focus-visible:ring-amber-500/60 disabled:opacity-40"
          style={{ background: open && !calendar ? T.insetStrong : T.inset, border: `1px solid ${T.border}`, color: T.inkSoft, ...(calendar ? { borderLeft: "none", borderRadius: 0, paddingRight: 20 } : {}) }}>
          <CalendarIcon />
        </button>
        {open && (
          <QuickDates calendar={calendar} value={value} onPickDate={finish} id={popoverId} label={label} hasValue={value !== null} alignLeft={place.alignLeft} above={place.above}
            onPickDays={(days) => finish(deadlineInDays(days))} onChooseDate={chooseDate} onClear={() => finish(null)} />
        )}
      </div>
      {hint && <p className="mt-1 text-xs" style={{ color: T.inkFaint }}>{hint}</p>}
    </div>
  );
}
