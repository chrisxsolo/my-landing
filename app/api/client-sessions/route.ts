import { portalSchedule, portalScheduleFields } from "@/lib/portalSchedule";
import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth/get-user";
import {
  buildClientSessionMatchKey,
  CLIENT_SESSION_TABLE,
  escapeIlikePattern,
  type ClientSessionRow,
  toClientSessionDTO,
} from "@/lib/clientSessions";
import {
  buildClientSessionSyncFields,
  buildClientSessionInsertSeed,
  INQUIRIES_TABLE,
  normalizeClientEmail,
  pickNewestInquiry,
  type InquirySeedRow,
} from "@/lib/clientSessionInquirySeed";
import { loadPortalDocumentsSafely } from "@/lib/portalDocuments/load";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

function sortSessions(rows: ClientSessionRow[]) {
  return [...rows].sort((a, b) => {
    const aTime = a.session_date ? new Date(a.session_date).getTime() : 0;
    const bTime = b.session_date ? new Date(b.session_date).getTime() : 0;
    return bTime - aTime;
  });
}

async function fetchRowsByEmail(email: string) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from(CLIENT_SESSION_TABLE)
    .select("*")
    .ilike("client_email", escapeIlikePattern(email))
    .returns<ClientSessionRow[]>();

  if (error) throw error;
  return data ?? [];
}

async function fetchRowsByUserId(userId: string) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from(CLIENT_SESSION_TABLE)
    .select("*")
    .eq("client_user_id", userId)
    .returns<ClientSessionRow[]>();

  if (error) throw error;
  return data ?? [];
}

async function fetchMatchingInquiries(email: string) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from(INQUIRIES_TABLE)
    .select("id,name,email,session_type,session_date,date_in_mind,location,school,preferred_time,booking_confirmed,created_at")
    .ilike("email", escapeIlikePattern(email))
    .returns<InquirySeedRow[]>();

  if (error) throw error;
  return data ?? [];
}

function matchingInquiry(row: ClientSessionRow, inquiries: InquirySeedRow[]) {
  const target = buildClientSessionMatchKey({
    clientEmail: row.client_email,
    sessionType: row.session_type,
    sessionDate: portalSchedule(row),
  });
  const matches = inquiries.filter((inquiry) => {
    const candidate = buildClientSessionMatchKey({
      clientEmail: inquiry.email,
      sessionType: inquiry.session_type,
      sessionDate: inquiry.session_date ?? inquiry.date_in_mind,
    });
    return candidate.email === target.email && candidate.sessionDate === target.sessionDate
      && candidate.sessionType === target.sessionType;
  });
  return matches.length === 1 ? matches[0] : null;
}

async function reconcileRows(rows: ClientSessionRow[], inquiries: InquirySeedRow[]) {
  const supabase = createSupabaseAdminClient();
  return Promise.all(rows.map(async (row) => {
    const inquiry = matchingInquiry(row, inquiries);
    if (!inquiry) return row;

    // Fill gaps only — admin edits to a session row must survive dashboard
    // loads, so inquiry-derived values never overwrite populated fields.
    const details = buildClientSessionSyncFields(inquiry);
    const updates: Partial<ClientSessionRow> = {};
    if (!row.client_name && details.client_name) updates.client_name = details.client_name;
    if (!row.session_type && details.session_type) updates.session_type = details.session_type;
    if (!row.location && details.location) updates.location = details.location;
    if (!row.session_date && details.session_date) Object.assign(updates, portalScheduleFields(details.session_date));
    if (Object.keys(updates).length === 0) return row;

    const { error } = await supabase.from(CLIENT_SESSION_TABLE).update(updates).eq("id", row.id)
      .eq("client_user_id", row.client_user_id).eq("client_email", row.client_email);
    if (error) throw error;
    return { ...row, ...updates };
  }));
}

async function linkEmailMatches(userId: string, email: string) {
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase
    .from(CLIENT_SESSION_TABLE)
    .update({ client_user_id: userId, google_linked_at: new Date().toISOString() })
    .is("client_user_id", null)
    .ilike("client_email", escapeIlikePattern(email));

  if (error) throw error;
}

async function createSessionFromInquiry(userId: string, email: string) {
  const [rowsByUserId, rowsByEmail] = await Promise.all([
    fetchRowsByUserId(userId),
    fetchRowsByEmail(email),
  ]);

  if (rowsByUserId.length > 0 || rowsByEmail.length > 0) {
    return null;
  }

  const inquiries = await fetchMatchingInquiries(email);
  const inquiry = pickNewestInquiry(inquiries);
  if (!inquiry) return null;

  const seed = buildClientSessionInsertSeed(userId, inquiry);
  if (!seed) return null;

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from(CLIENT_SESSION_TABLE)
    .insert(seed)
    .select("*")
    .single<ClientSessionRow>();

  if (error) throw error;
  return data;
}

export async function GET(req: NextRequest) {
  try {
    const user = await getUserFromRequest(req);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const email = user.email_confirmed_at ? normalizeClientEmail(user.email) : null;
    if (email) await linkEmailMatches(user.id, email);

    const linked = await fetchRowsByUserId(user.id);
    const created = !linked.length && email ? await createSessionFromInquiry(user.id, email) : null;
    const rows = created ? [created] : linked;
    const inquiries = rows.length && email ? await fetchMatchingInquiries(email) : [];
    const reconciledRows = await reconcileRows(rows, inquiries);
    // Document links go only to the address they were sent to: a session
    // reached through an account link under another email gets none.
    const ownRows = email ? reconciledRows.filter(row => normalizeClientEmail(row.client_email) === email) : [];
    const documents = await loadPortalDocumentsSafely(createSupabaseAdminClient(), ownRows);
    const sessions = sortSessions(reconciledRows).map((row) => toClientSessionDTO(row, documents.get(row.id)));
    return NextResponse.json({ sessions });
  } catch {
    console.error("[client-sessions] Could not load account sessions");
    return NextResponse.json({ error: "Failed to load sessions" }, { status: 500 });
  }
}
