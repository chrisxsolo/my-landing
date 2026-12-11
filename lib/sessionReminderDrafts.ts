import { normalizeReminderTiming } from "./sessionReminderTiming";

export interface SavedReminderDraft { subject: string; body: string }
const draftKey = (id: string | number) => `draft_session_reminders_${id}`;
const legacyKey = (id: string | number) => `reminders_${id}`;

export function loadReminderEdits(id: string | number): Record<string, SavedReminderDraft> {
  const legacy = JSON.parse(localStorage.getItem(legacyKey(id)) || "{}");
  const current = JSON.parse(localStorage.getItem(draftKey(id)) || "{}");
  return Object.fromEntries(Object.entries({ ...legacy, ...current })
    .filter((entry): entry is [string, SavedReminderDraft] => {
      const value = entry[1] as SavedReminderDraft | null;
      return !!value && typeof value.subject === "string" && typeof value.body === "string";
    }).map(([type, value]) => [type, { ...value, body: normalizeReminderTiming(type, value.body) }]));
}

export function saveReminderEdits(id: string | number, edits: Record<string, SavedReminderDraft>): void {
  localStorage.setItem(draftKey(id), JSON.stringify({ ...loadReminderEdits(id), ...edits }));
}
