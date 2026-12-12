import { clockOf, isRealDate, localDateAndMinutes, localToInstant } from "./invoiceDraft/localTime.ts";
import { businessDate, BUSINESS_TIME_ZONE } from "./extension/sessionDates.ts";

type StoredSchedule = { session_date?: string | null; session_day?: string | null };

export function portalScheduleFields(value: string | null) {
  const day = !value || isRealDate(value) ? value : businessDate(new Date(value));
  return { session_date: value, session_day: day };
}

// An exact booking written by another integration supersedes the old marker.
export function portalSchedule(row: StoredSchedule) {
  const { session_day: day, session_date: value } = row;
  if (day && value && Date.parse(value) === Date.parse(day)) return day;
  return value ?? null;
}

export function portalScheduleInput(value: string | null) {
  if (!value || isRealDate(value)) return value ?? "";
  const local = localDateAndMinutes(new Date(value), BUSINESS_TIME_ZONE);
  return local.date + "T" + clockOf(local.minutes);
}

export function parsePortalSchedule(text: string) {
  if (isRealDate(text.trim())) return text.trim();
  const local = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
  if (local) {
    const result = localToInstant(local[1], Number(local[2]) * 60 + Number(local[3]), BUSINESS_TIME_ZONE);
    return result.status === "ok" ? result.instant.toISOString() : undefined;
  }
  if (!/^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d\d:\d\d)$/.test(text) || !isRealDate(text.slice(0, 10))) return undefined;
  return Number.isFinite(Date.parse(text)) ? new Date(text).toISOString() : undefined;
}
