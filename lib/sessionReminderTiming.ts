import type { ReminderEmailType } from "./reminderEmail";

export const STUDIO_TIME_ZONE = "America/Los_Angeles";
export const SESSION_REMINDER_OPTIONS = [
  { id: "48hr", label: "Two days before" },
  { id: "day-before", label: "Day before" },
  { id: "morning-of", label: "Day of" },
  { id: "thank-you", label: "Day after" },
  { id: "gallery-delivery", label: "Gallery delivery" },
] as const;
export type QuickReminderType = ReminderEmailType | "payment";

export function studioDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: STUDIO_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function daysUntilSession(date: string | null, now = new Date()): number | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const timestamp = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) return null;
  return Math.round((timestamp - Date.parse(`${studioDate(now)}T00:00:00Z`)) / 86_400_000);
}

export function dueSessionReminder(date: string | null, now = new Date()): ReminderEmailType | null {
  switch (daysUntilSession(date, now)) {
    case 2: return "48hr";
    case 1: return "day-before";
    case 0: return "morning-of";
    case -1: return "thank-you";
    default: return null;
  }
}

// Repair the old opening in generated and locally saved drafts. Preparation
// advice such as "lay outfits out the night before" remains untouched.
export function normalizeReminderTiming(type: string, body: string): string {
  if (!["48hr", "day-before", "morning-of"].includes(type)) return body;
  return body.replace(/\b(reach(?:ing)? out|check(?:ing)? in|touch(?:ing)? base|connect(?:ing)? with you)(?:\s+(?:with you|again))?\s+(?:(?:on )?the (?:night|evening) before|tonight before)\b/gi, "$1 ahead of")
    .replace(/\b(reach(?:ing)? out|check(?:ing)? in|touch(?:ing)? base)\s+tonight\b/gi, "$1 today")
    .replace(/^Good (?:evening|morning)\b/i, "Hi");
}
