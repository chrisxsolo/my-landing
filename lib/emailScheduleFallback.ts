// Microsoft Recognizers-Text for ordinal dates and clocks written in words.
// Only short, cited phrases reach the recognizer. Avoid ranges, modifiers,
// partial matches and results that leave the meridiem open.
import { Culture, DateTimeOptions, recognizeDateTime } from "@microsoft/recognizers-text-date-time";
import { isRealDate } from "./invoiceDraft/localTime";

type Resolution = { type: string; value: string; timex: string; Mod?: string };

function resolutions(text: string, day: string, kind: "date" | "time"): Resolution[] {
  const [year, month, date] = day.split("-").map(Number);
  const reference = new Date(year, month - 1, date, 12);
  try {
    const hits = recognizeDateTime(text, Culture.English, DateTimeOptions.None, reference);
    const [hit] = hits;
    if (hits.length !== 1 || hit.start !== 0 || hit.end !== text.length - 1) return [];
    const values = hit.resolution?.values as Resolution[] | undefined;
    return values?.every(v => v.type === kind && !v.Mod && typeof v.value === "string") ? values : [];
  } catch {
    console.error("[email-schedule] Could not resolve written date or time");
    return [];
  }
}

const ORDINAL = /\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\w+teenth|twentieth|thirtieth|last|\d{1,2}(?:st|nd|rd|th))\b/i;

export function writtenDay(text: string, day: string): string | null {
  if (!ORDINAL.test(text)) return null;
  const values = resolutions(text, day, "date");
  if (!values.length || !values.every(v => isRealDate(v.value))) return null;
  if (values.length === 1) return values[0].value;
  // Yearless dates often have both a past and a future resolution.
  if (!values.every(v => v.timex === values[0].timex && v.timex.startsWith("XXXX-"))) return null;
  const future = values.filter(v => v.value >= day);
  return future.length === 1 ? future[0].value : null;
}

export function writtenClock(text: string, day: string): number | null {
  if (!/\b(?:am|pm|morning|afternoon|evening)\b/i.test(text)) return null;
  const values = resolutions(text.replace(/^at /i, ""), day, "time");
  if (values.length !== 1 || !/^(?:[01]\d|2[0-3]):[0-5]\d:00$/.test(values[0].value)) return null;
  const [hours, minutes] = values[0].value.split(":").map(Number);
  return hours * 60 + minutes;
}
