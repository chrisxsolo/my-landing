"use client";
import { useState } from "react";
import { C } from "@/lib/colors";
import { dueSessionReminder, SESSION_REMINDER_OPTIONS } from "@/lib/sessionReminderTiming";
import type { Session } from "./SessionCalendar";

export default function SessionCalendarUpcoming({ sessions, today, onClientClick, onReschedule }: {
  sessions: Session[]; today: string; onClientClick: (id: number) => void;
  onReschedule?: (id: number, date: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const next = sessions.filter(session => session.session_date >= today).sort((a, b) => a.session_date.localeCompare(b.session_date)).slice(0, 3);
  if (!next.length) return null;
  async function save(id: number) {
    if (!date || !onReschedule) return;
    setBusy(true);
    try { await onReschedule(id, `${date}T12:00`); setEditing(null); }
    finally { setBusy(false); }
  }
  return <div className="mt-4 space-y-2">
    <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: C.admin.inkFaint }}>Next Up</p>
    {next.map(session => {
      const due = dueSessionReminder(session.session_date);
      return <div key={session.id} className="rounded-xl p-3" style={{ background: C.admin.inset }}>
        <div className="flex items-center gap-2">
          <button className="text-left flex-1 min-w-0" onClick={() => onClientClick(session.id)} aria-label={`Quick emails for ${session.name}`}>
            <span className="block text-sm font-bold truncate" style={{ color: C.admin.ink }}>{session.name}</span>
            <span className="text-xs" style={{ color: C.admin.inkFaint }}>{session.session_date} · {session.session_type || "Session"}</span>
          </button>
          <button className="rounded-lg px-2 py-1 text-xs font-bold" style={{ background: C.admin.amberBg, color: C.admin.amber }} onClick={() => onClientClick(session.id)}>{SESSION_REMINDER_OPTIONS.find(option => option.id === due)?.label ?? "Quick emails"}</button>
          {onReschedule && <button title="Reschedule session" aria-label={`Reschedule ${session.name}`} onClick={() => { setEditing(editing === session.id ? null : session.id); setDate(session.session_date); }}>📅</button>}
        </div>
        {editing === session.id && <div className="mt-2 flex gap-2">
          <input type="date" aria-label="New session date" value={date} onChange={event => setDate(event.target.value)} className="min-w-0 flex-1 rounded-lg p-1 text-sm" style={{ background: C.admin.panelSolid, color: C.admin.ink, colorScheme: "light" }} />
          <button disabled={busy || !date} onClick={() => save(session.id)} style={{ color: C.admin.amber }}>{busy ? "Saving…" : "Save"}</button>
        </div>}
      </div>;
    })}
  </div>;
}
