import { PT } from "@/lib/pacific";
// Quick deadlines for due dates and Sign by: "in N days" is N calendar days
// after today on the studio's own calendar. The date is worked out once,
// when it is picked, and stored as a plain YYYY-MM-DD like any other date,
// so a saved deadline never moves.

import { CLIENT_SESSION_TIME_ZONE } from "../clientSessions";

export const DEADLINE_PRESET_DAYS = [3, 4, 6, 7, 14] as const;
export const MAX_CUSTOM_DEADLINE_DAYS = 365;

const MS_PER_DAY = 86_400_000;

export interface DeadlinePreset {
  days: number;
  label: string;
  date: string;
}

/** The studio's calendar date (YYYY-MM-DD) at `now`, whatever timezone the device is in. */
export function businessToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: CLIENT_SESSION_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** `days` calendar days after a YYYY-MM-DD date. Pure calendar arithmetic: no clock, no timezone. */
export function addCalendarDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

/** The date `days` calendar days from today on the studio's calendar. */
export function deadlineInDays(days: number, now: Date = new Date()): string {
  return addCalendarDays(businessToday(now), days);
}

export function deadlinePresets(today: string): DeadlinePreset[] {
  return DEADLINE_PRESET_DAYS.map((days) => ({ days, label: `In ${days} days`, date: addCalendarDays(today, days) }));
}

/** A typed number of days: a positive whole number up to a year, or null. */
export function parseCustomDays(text: string): number | null {
  const trimmed = text.trim();
  if (!/^[0-9]{1,3}$/.test(trimmed)) return null;
  const days = Number(trimmed);
  return days >= 1 && days <= MAX_CUSTOM_DEADLINE_DAYS ? days : null;
}

/** A YYYY-MM-DD date as a person reads it, e.g. "Sat, Dec 12". The year is added when it is not this year. */
export function formatDeadlineDate(date: string, today: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  return new Intl.DateTimeFormat("en-US", { timeZone: PT, weekday: "short", month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) })
    .format(new Date(Date.UTC(year, month - 1, day, 12)));
}
