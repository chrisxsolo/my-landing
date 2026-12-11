// Apply before sending, again at ingestion, and on historic data. Keep short
// marketing tags, discarding links, emails and phone-shaped strings.
export function campaignLabel(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!/^[a-z0-9][a-z0-9_. -]{0,119}$/i.test(value)) return null;
  if (/^(?:[0-9 .-]){10,}$/.test(value)) return null;
  return value;
}
