// What the photographer set by hand in the extension panel, and the facts a
// panel sends back so a recalculation does not read Gmail again. An override
// always wins over the thread and over anything calculated: it replaces the
// fact it names and the draft is resolved again through the same rules, so
// the price, the description, the travel fee and the end time follow it.

import { z } from "zod";
import { formatClock, isRealDate } from "./localTime";
import {
  FACT_STATUSES, PACKAGE_SELECTIONS, RUSH_PREVIEW_SELECTIONS, TIME_STATUSES, TOTAL_KINDS, type SessionFacts,
} from "./types";

const MAX_OVERRIDE_MINUTES = 480;
const MAX_TEXT = 300;

export const draftOverridesSchema = z.object({
  /** The session date, "YYYY-MM-DD": taken as confirmed by the photographer. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isRealDate, "not a calendar date").optional(),
  /** The shoot location as typed. */
  location: z.string().trim().min(1).max(160).optional(),
  /** The session length; the package and its price follow it. */
  durationMinutes: z.number().int().positive().max(MAX_OVERRIDE_MINUTES).optional(),
  /** Local start, "HH:MM": a typed time, or a suggested one the photographer approved. */
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
}).strict();
export type DraftOverrides = z.infer<typeof draftOverridesSchema>;
export type OverrideKey = keyof DraftOverrides;
export const OVERRIDE_KEYS = ["date", "location", "durationMinutes", "startTime"] as const satisfies readonly OverrideKey[];

const text = z.string().max(MAX_TEXT).nullable();
const selectionSource = z.enum(["inquiry", "email"]).nullable();
const messageNumber = z.number().int().positive().nullable();

/** SessionFacts as the extension hands them back. Anything that is not exactly this shape is refused and the thread is read again. */
export const sessionFactsSchema: z.ZodType<SessionFacts> = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  readable: text,
  date_status: z.enum(FACT_STATUSES).nullable(),
  time: text,
  time_status: z.enum(TIME_STATUSES).nullable(),
  package: z.object({ status: z.enum(PACKAGE_SELECTIONS), minutes: z.number().int().positive().nullable(), source_message: messageNumber }),
  location: text,
  session_type: text,
  total_fee: z.number().nonnegative().nullable(),
  total_kind: z.enum(TOTAL_KINDS).nullable(),
  total_status: z.enum(FACT_STATUSES).nullable(),
  includes_travel: z.boolean().nullable(),
  people: z.number().int().positive().nullable(),
  deliverables: text,
  sports_team_offer: z.boolean(),
  rush_preview: z.object({
    selection: z.enum(RUSH_PREVIEW_SELECTIONS), source: selectionSource, source_message: messageNumber,
    included_in_total: z.boolean().nullable(), total_fee_message: messageNumber,
  }),
  contract_terms: z.object({
    images: z.object({ count: z.number().int().positive(), per_person: z.boolean(), verified: z.boolean() }).nullable(),
    expedited_gallery: z.object({ selection: z.enum(RUSH_PREVIEW_SELECTIONS), source: selectionSource }),
  }),
  confidence: z.enum(["high", "medium", "low"]),
  source: z.enum(["email", "inquiry", "none"]),
  email_status: z.enum(["read", "partial", "unparsed", "none", "unavailable"]),
  email_coverage: z.object({
    messages: z.number().int().nonnegative(), failed: z.number().int().nonnegative(),
    omitted: z.number().int().nonnegative(), truncated: z.number().int().nonnegative(),
  }).nullable(),
  revision: z.string().max(MAX_TEXT).nullable(),
});

const minutesOf = (clock: string): number => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));

/**
 * The facts with the photographer's overrides in place. Applying them twice
 * changes nothing, so the resolver and the draft builder can both call this.
 */
export function factsWithOverrides(facts: SessionFacts, overrides: DraftOverrides = {}): SessionFacts {
  return {
    ...facts,
    ...(overrides.date ? { date: overrides.date, date_status: "confirmed" as const } : {}),
    ...(overrides.location ? { location: overrides.location } : {}),
    ...(overrides.durationMinutes ? { package: { status: "selected" as const, minutes: overrides.durationMinutes, source_message: null } } : {}),
    ...(overrides.startTime ? { time: formatClock(minutesOf(overrides.startTime)), time_status: "confirmed" as const } : {}),
  };
}

/** Which facts the photographer set, in a fixed order, for the draft to say so. */
export function overriddenKeys(overrides: DraftOverrides = {}): OverrideKey[] {
  return OVERRIDE_KEYS.filter((key) => overrides[key] !== undefined);
}
