"use client";
import { PT } from "@/lib/pacific";

import { useState } from "react";
import { addCalendarDays } from "@/lib/invoices/deadlinePresets";
import { C } from "@/lib/colors";

export function InvoiceCalendar({ value, today, onPick }: { value: string | null; today: string; onPick: (date: string) => void }) {
  const [month, setMonth] = useState((value ?? today).slice(0, 7) + "-01");
  const first = new Date(`${month}T12:00:00Z`);
  const offset = first.getUTCDay();
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const title = first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: PT });
  const changeMonth = (delta: number) => setMonth(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + delta, 1)).toISOString().slice(0, 10));
  return <div className="p-4" onKeyDown={event => { if (event.key !== "Escape") event.stopPropagation(); }}>
    <div className="mb-5 flex items-center justify-between gap-3"><strong>{title}</strong><div className="flex gap-3">
      <button type="button" aria-label="Previous month" onClick={() => changeMonth(-1)} className="h-8 w-8 text-xl">←</button>
      <button type="button" aria-label="Next month" onClick={() => changeMonth(1)} className="h-8 w-8 text-xl">→</button>
    </div></div>
    <div className="grid grid-cols-7 text-center">
      {["S", "M", "T", "W", "T", "F", "S"].map((day, index) => <span key={index} className="pb-3 text-sm" style={{ color: C.invoiceEditor.muted }}>{day}</span>)}
      {Array.from({ length: Math.ceil((days + offset) / 7) * 7 }, (_, index) => {
        const date = addCalendarDays(month, index - offset);
        const inMonth = date.slice(0, 7) === month.slice(0, 7);
        return <button key={date} type="button" aria-label={date} aria-pressed={date === value} onClick={() => onPick(date)} className="h-10 text-sm hover:opacity-70"
          style={{ background: date === value ? C.invoiceEditor.accent : "transparent", color: date === value ? C.white : inMonth ? C.invoiceEditor.ink : C.invoiceEditor.muted }}>
          {Number(date.slice(-2))}
        </button>;
      })}
    </div>
  </div>;
}
