import { PT } from "@/lib/pacific";
// The session details an invoice description carries below the services
// paragraph. Pixieset's invoice has no session-time field, so the place, the
// date and the time are written here. A date or time appears only once it is
// confirmed (agreed in email, or set by the photographer in the panel): a
// suggested golden-hour time is never written as if the client agreed to it.

import { formatClock } from "./localTime";
import type { InvoiceDraft } from "./types";

export const DESCRIPTION_LINE_LABELS = ["Location", "Date", "Time"] as const;

type SessionDetails = Pick<InvoiceDraft["session"], "location" | "date" | "dateStatus" | "timeDetail">;

/** "2026-12-17" → "December 17, 2026". */
function longDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: PT, month: "long", day: "numeric", year: "numeric" }).format(new Date(`${iso}T12:00:00Z`));
}

const minutesOf = (clock: string): number => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));

/** "16:00", "16:30" → "4:00 pm – 4:30 pm". */
function clockRange(start: string, end: string | null): string {
  return [start, end].filter((clock): clock is string => clock !== null).map((clock) => formatClock(minutesOf(clock))).join(" – ");
}

/** The "Location:", "Date:" and "Time:" lines the booking has earned, in that order. */
export function sessionDetailLines(session: SessionDetails): string[] {
  const { timeDetail } = session;
  return [
    session.location ? `Location: ${session.location}` : null,
    session.date && session.dateStatus === "confirmed" ? `Date: ${longDate(session.date)}` : null,
    timeDetail.status === "confirmed" && timeDetail.start ? `Time: ${clockRange(timeDetail.start, timeDetail.end)}` : null,
  ].filter((line): line is string => line !== null);
}
