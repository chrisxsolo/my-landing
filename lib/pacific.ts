import { BUSINESS_TIME_ZONE, businessDate } from "./extension/sessionDates.ts";
import { resolveLocalTime, wallTimeAt } from "./contentPublishing/localTime.ts";

export { BUSINESS_TIME_ZONE as PT, businessDate };

// Calendar-only values are already studio days. A UTC noon anchor preserves
// them through both Pacific offsets when a formatter needs an instant.
export function dateForDisplay(value: string): Date {
  return new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value + "T12:00:00Z" : value);
}

export function pacificDay(value?: string | null): string {
  if (!value) return "";
  const date = dateForDisplay(value);
  return Number.isFinite(date.getTime()) ? businessDate(date) : "";
}

// Zero-based months and overflow match Date's calendar constructor.
export function pacificMidnight(year: number, month: number, day = 1): Date {
  const calendar = new Date(Date.UTC(year, month, day));
  if (Number.isNaN(calendar.getTime())) return calendar;
  const result = resolveLocalTime({
    year: calendar.getUTCFullYear(), month: calendar.getUTCMonth() + 1,
    day: calendar.getUTCDate(), hour: 0, minute: 0,
  }, BUSINESS_TIME_ZONE);
  if (result.kind !== "ok") throw new Error("Cannot determine Pacific midnight");
  return result.instant;
}

export function pacificParts(now = new Date()) {
  const { year, month, day, hour } = wallTimeAt(now, BUSINESS_TIME_ZONE);
  return { year, month: month - 1, day, hour };
}

export function dayStart(now = new Date(), offset = 0): Date {
  const { year, month, day } = pacificParts(now);
  return pacificMidnight(year, month, day + offset);
}

export function dayEnd(now = new Date(), offset = 0): Date {
  return new Date(dayStart(now, offset + 1).getTime() - 1);
}
