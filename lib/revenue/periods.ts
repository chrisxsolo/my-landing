// Date-range presets and comparison-period derivation for the Revenue dashboard.
// A payment's date of record is paid_at ?? session_date (same convention as
// lib/paymentAnalytics.ts). All ranges are inclusive.

import { businessDate, dateForDisplay, dayEnd, dayStart, pacificMidnight, pacificParts, PT } from "@/lib/pacific";
import { buildMonthPeriod, type PaymentPeriod } from "@/lib/paymentAnalytics";

export type DatePreset =
  | "thisMonth"
  | "lastMonth"
  | "last30"
  | "last90"
  | "ytd"
  | "lastYear"
  | "gradSeason"
  | "all"
  | "custom";

export type CompareMode = "prevPeriod" | "prevMonth" | "prevYear" | "none";

export const DATE_PRESETS: { value: DatePreset; label: string }[] = [
  { value: "thisMonth", label: "This month" },
  { value: "lastMonth", label: "Last month" },
  { value: "last30", label: "Last 30 days" },
  { value: "last90", label: "Last 90 days" },
  { value: "ytd", label: "Year to date" },
  { value: "lastYear", label: "Last year" },
  { value: "gradSeason", label: "Grad season" },
  { value: "all", label: "All time" },
  { value: "custom", label: "Custom" },
];

export const COMPARE_MODES: { value: CompareMode; label: string }[] = [
  { value: "prevPeriod", label: "vs previous period" },
  { value: "prevMonth", label: "vs previous month" },
  { value: "prevYear", label: "vs previous year" },
  { value: "none", label: "No comparison" },
];

const DAY_MS = 24 * 60 * 60 * 1000;

function rangeLabel(start: Date, end: Date): string {
  const opts: Intl.DateTimeFormatOptions = { timeZone: PT, month: "short", day: "numeric" };
  const sameYear = pacificParts(start).year === pacificParts(end).year;
  const s = start.toLocaleDateString("en-US", sameYear ? opts : { ...opts, year: "numeric" });
  const e = end.toLocaleDateString("en-US", { ...opts, year: "numeric" });
  return `${s} – ${e}`;
}

/** Graduation season = March 1 through June 30. */
export function gradSeasonPeriod(year: number): PaymentPeriod {
  return {
    start: pacificMidnight(year, 2),
    end: new Date(pacificMidnight(year, 6).getTime() - 1),
    label: `Grad season ${year}`,
  };
}

export function buildPresetPeriod(
  preset: DatePreset,
  now = new Date(),
  custom?: { start: string; end: string },
): PaymentPeriod {
  const { year, month } = pacificParts(now);
  switch (preset) {
    case "thisMonth":
      return buildMonthPeriod(year, month);
    case "lastMonth":
      return buildMonthPeriod(year, month - 1);
    case "last30": {
      const end = dayEnd(now);
      const start = dayStart(now, -29);
      return { start, end, label: "Last 30 days" };
    }
    case "last90": {
      const end = dayEnd(now);
      const start = dayStart(now, -89);
      return { start, end, label: "Last 90 days" };
    }
    case "ytd":
      return {
        start: pacificMidnight(year, 0),
        end: dayEnd(now),
        label: `${year} YTD`,
      };
    case "lastYear":
      return {
        start: pacificMidnight(year - 1, 0),
        end: new Date(pacificMidnight(year, 0).getTime() - 1),
        label: `${year - 1}`,
      };
    case "gradSeason": {
      // If grad season hasn't started yet this year, show last year's.
      const seasonYear = month >= 2 ? year : year - 1;
      return gradSeasonPeriod(seasonYear);
    }
    case "custom": {
      const start = custom?.start ? dayStart(dateForDisplay(custom.start)) : null;
      const end = custom?.end ? dayEnd(dateForDisplay(custom.end)) : null;
      if (!start || !end || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
        return { start: null, end: null, label: "Custom range" };
      }
      return { start, end, label: rangeLabel(start, end) };
    }
    case "all":
    default:
      return { start: null, end: null, label: "All time" };
  }
}

/**
 * Derive the comparison period for a selected period. Returns null when no
 * meaningful comparison exists (open-ended ranges, compare mode off).
 */
export function buildComparisonPeriod(
  period: PaymentPeriod,
  mode: CompareMode,
): PaymentPeriod | null {
  if (mode === "none" || !period.start || !period.end) return null;
  const { start, end } = period;

  const a = pacificParts(start);
  const b = pacificParts(end);
  const lastDay = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  if (mode === "prevPeriod") {
    const wholeMonths = a.day === 1 && b.day === lastDay(b.year, b.month);
    const months = (b.year - a.year) * 12 + b.month - a.month + 1;
    const days = (Date.parse(businessDate(end)) - Date.parse(businessDate(start))) / DAY_MS + 1;
    const prevStart = wholeMonths ? pacificMidnight(a.year, a.month - months) : dayStart(start, -days);
    const prevEnd = dayEnd(start, -1);
    return { start: prevStart, end: prevEnd, label: rangeLabel(prevStart, prevEnd) };
  }
  function shifted({ year, month, day }: typeof a) {
    const target = month - (mode === "prevMonth" ? 1 : 12);
    return pacificMidnight(year, target, Math.min(day, lastDay(year, target)));
  }
  const prevStart = shifted(a);
  const prevEnd = dayEnd(shifted(b));
  return { start: prevStart, end: prevEnd, label: rangeLabel(prevStart, prevEnd) };
}

/** Fraction of the period that has elapsed as of `now`, clamped to [0,1]. */
export function elapsedFraction(period: PaymentPeriod, now = new Date()): number {
  if (!period.start || !period.end) return 1;
  const total = period.end.getTime() - period.start.getTime();
  if (total <= 0) return 1;
  const elapsed = now.getTime() - period.start.getTime();
  return Math.min(1, Math.max(0, elapsed / total));
}
