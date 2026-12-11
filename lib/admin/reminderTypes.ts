export type ReminderDocumentType = "invoices" | "contracts";
export const RECENT_REMINDER_DAYS = 3;
export const MAX_REMINDER_BATCH = 25;
export interface ReminderPreview {
  id: string; label: string; to: string; subject: string; message: string; html: string; text: string;
  lastSentAt: string | null; problems: string[]; reviewHash: string;
}
export function isRecentReminder(lastSentAt: string | null, now = Date.now()): boolean {
  return !!lastSentAt && Date.parse(lastSentAt) > now - RECENT_REMINDER_DAYS * 86400000;
}
