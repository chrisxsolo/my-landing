// Option values shared by the standard schedule fields and the proposal
// planning fields. One list, so switching session type never leaves the
// "preferred time" select holding a value its current options don't include.
export const PREFERRED_TIME_OPTIONS = [
  "Early morning (golden hour)",
  "Morning",
  "Midday",
  "Afternoon",
  "Late afternoon / golden hour",
] as const;
