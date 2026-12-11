// ─────────────────────────────────────────────────────────────────────────────
// Pure planning for the details the thread scan reads out of a client's email:
// the meeting point and the gallery link. No I/O.
//
// Invariants:
//   • Only a session flagged portal_autofill is touched, so sessions that
//     existed before the portal filled itself in keep exactly what they show.
//   • A field is only ever filled in, never replaced: anything typed by hand
//     or set by an earlier run stays.
// ─────────────────────────────────────────────────────────────────────────────

import type { SessionPlan, SyncSession } from "@/lib/timelineSync/plan";

export type ThreadDetails = { meetingPoint: string | null; galleryUrl: string | null };

const NOTHING: SessionPlan = { updates: {}, parts: [] };

/** `onlySession` is whether this is the client's single portal session. */
export function planSessionDetails(
  session: SyncSession,
  details: ThreadDetails | undefined,
  onlySession: boolean,
): SessionPlan {
  if (!details || !onlySession || session.portal_autofill !== true) return NOTHING;
  const updates: Record<string, string> = {};
  const parts: string[] = [];
  if (details.meetingPoint && !session.meeting_point) {
    updates.meeting_point = details.meetingPoint;
    parts.push("meeting point set");
  }
  if (details.galleryUrl && !session.gallery_url) {
    updates.gallery_url = details.galleryUrl;
    parts.push("gallery link set");
  }
  return { updates, parts };
}

export function mergeSessionPlans(first: SessionPlan, second: SessionPlan): SessionPlan {
  return { updates: { ...first.updates, ...second.updates }, parts: [...first.parts, ...second.parts] };
}
