import { T } from "@/app/admin/adminTheme";
import { CLIENT_SESSION_STATUS_LABELS, type AdminClientSessionDTO } from "@/lib/clientSessions";

export default function AdminSessionSummary({ session, date }: { session: AdminClientSessionDTO; date: string }) {
  const color = session.currentStatus === "delivered" ? T.green : session.currentStatus === "editing" ? T.violet : T.amber;
  return (
    <summary aria-label={`Manage ${session.clientName || session.clientEmail}, ${session.sessionType || "session"}, ${date}, ${CLIENT_SESSION_STATUS_LABELS[session.currentStatus]}`} className="group/summary grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 pl-4 pr-20 py-3 hover:bg-white/[.035] sm:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,.9fr)_auto] sm:items-center sm:pl-5 sm:pr-24 [&::-webkit-details-marker]:hidden">
      <span className="min-w-0">
        <span className="block break-words text-xl leading-tight" style={{ color: T.ink, fontFamily: T.display }}>{session.clientName || "Unnamed client"}</span>
        <span className="mt-1 block break-all text-xs" style={{ color: T.inkFaint }}>{session.clientEmail}</span>
      </span>
      <span className="col-span-2 min-w-0 text-sm sm:col-auto" style={{ color: T.inkSoft }}>
        <span className="break-words">{session.sessionType || "Session type pending"}</span>
        <span className="ml-2 inline-block text-xs sm:ml-0 sm:mt-1 sm:block" style={{ color: T.inkFaint }}>{date}</span>
      </span>
      <span className="col-start-1 row-start-3 inline-flex items-center gap-2 text-xs sm:col-auto sm:row-auto font-semibold" style={{ color }}>
        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
        {CLIENT_SESSION_STATUS_LABELS[session.currentStatus]}
      </span>
      <span className="col-start-2 row-start-3 inline-flex min-h-6 items-center justify-end gap-2 self-start text-xs font-semibold sm:col-auto sm:row-auto sm:self-center" style={{ color: T.inkSoft }}>
        Manage
        <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" className="group-open/row:rotate-180"><path d="m4 6 4 4 4-4" /></svg>
      </span>
    </summary>
  );
}
