// Pure: which portal session a native document belongs to. A document is only
// ever offered to the client it is addressed to, so every session and inquiry
// passed in here already shares the document's email address.

import { findMatchingClientSession } from "@/lib/clientSessions";

export type MatchSession = {
  id: string;
  client_email: string;
  session_type: string | null;
  session_date: string | null;
};

export type MatchInquiry = {
  id: number;
  session_type: string | null;
  session_date: string | null;
  date_in_mind: string | null;
};

export type DocumentLinks = {
  client_session_id?: string | null;
  inquiry_id?: number | null;
};

/**
 * The session a document sits on, or null when that is not certain:
 *   1. the session the document names;
 *   2. otherwise the client's only session;
 *   3. otherwise the session matching the document's booking by type and date.
 * A client with several sessions and a document tied to none of them gets
 * nothing, rather than one booking's invoice appearing on another.
 */
export function sessionForDocument<T extends MatchSession>(
  sessions: readonly T[],
  inquiries: readonly MatchInquiry[],
  links: DocumentLinks,
): T | null {
  if (links.client_session_id) {
    return sessions.find((session) => session.id === links.client_session_id) ?? null;
  }
  if (sessions.length === 1) return sessions[0];
  const inquiry = inquiries.find((row) => row.id === links.inquiry_id);
  if (!inquiry || !sessions.length) return null;
  const match = findMatchingClientSession([...sessions], {
    clientEmail: sessions[0].client_email,
    sessionType: inquiry.session_type,
    sessionDate: inquiry.session_date ?? inquiry.date_in_mind,
  });
  return match ? sessions.find((session) => session.id === match.id) ?? null : null;
}

/** Groups documents under the session each belongs to; unplaced ones are dropped. */
export function groupBySession<D extends DocumentLinks>(
  sessions: readonly MatchSession[],
  inquiries: readonly MatchInquiry[],
  documents: readonly D[],
): Map<string, D[]> {
  const groups = new Map<string, D[]>();
  for (const document of documents) {
    const session = sessionForDocument(sessions, inquiries, document);
    if (session) groups.set(session.id, [...(groups.get(session.id) ?? []), document]);
  }
  return groups;
}
