import { dayStart, dayEnd, PT } from "../pacific.ts";

export const MIN_ADMIN_DAY_OFFSET = 1;
export const MAX_ADMIN_DAY_OFFSET = 7;

export type AdminDayRange = {
  currStart: Date;
  currEnd: Date;
  prevStart: Date;
  prevEnd: Date;
  periodLabel: string;
  trendLabel: string;
};

const DAY_LABEL_FORMAT: Intl.DateTimeFormatOptions = {
  timeZone: PT, weekday: "short",
  month: "short",
  day: "numeric",
};

function formatDay(date: Date): string {
  return date.toLocaleDateString("en-US", DAY_LABEL_FORMAT);
}

export function clampAdminDayOffset(offset: number): number {
  return Math.min(Math.max(offset, MIN_ADMIN_DAY_OFFSET), MAX_ADMIN_DAY_OFFSET);
}

export function buildAdminDayRange(now: Date, offset: number): AdminDayRange {
  const selectedOffset = clampAdminDayOffset(offset);
  const currStart = dayStart(now, -selectedOffset);
  const currEnd = dayEnd(currStart);
  const prevStart = dayStart(currStart, -1);
  const prevEnd = dayEnd(prevStart);

  return {
    currStart,
    currEnd,
    prevStart,
    prevEnd,
    periodLabel: formatDay(currStart),
    trendLabel: `the previous day (${formatDay(prevStart)})`,
  };
}
