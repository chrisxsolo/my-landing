const journalDate = new Intl.DateTimeFormat("en-US", {
  month: "long", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles",
});

export function formatJournalDate(iso: string) {
  return journalDate.format(new Date(iso));
}
