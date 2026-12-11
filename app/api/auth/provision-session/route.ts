import { NextRequest, NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth/get-user";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { CLIENT_SESSION_TABLE, escapeIlikePattern } from "@/lib/clientSessions";
import {
  buildClientSessionInsertSeed,
  type InquirySeedRow,
} from "@/lib/clientSessionInquirySeed";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const user = await getUserFromRequest(req);
  if (!user?.email_confirmed_at || !user.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return provision(user.id, user.email.toLowerCase().trim()).catch(() => {
    console.error("[provision-session] Could not provision account");
    return NextResponse.json({ error: "Could not load your session. Please retry." }, { status: 500 });
  });
}

async function provision(userId: string, email: string) {
  const admin = createSupabaseAdminClient();


  const pattern = escapeIlikePattern(email);
  const { data: existing, error: readError } = await admin.from(CLIENT_SESSION_TABLE)
    .select("id").ilike("client_email", pattern).limit(1);
  if (readError) throw readError;
  if (existing?.length) {
    const { data, error } = await admin.from(CLIENT_SESSION_TABLE)
      .update({ client_user_id: userId, google_linked_at: new Date().toISOString() })
      .ilike("client_email", pattern).is("client_user_id", null).select("id");
    if (error) throw error;
    return NextResponse.json({ ok: true, linked: data?.length ?? 0 });
  }

  const { data: owned, error: ownerError } = await admin.from(CLIENT_SESSION_TABLE)
    .select("id").eq("client_user_id", userId).limit(1);
  if (ownerError) throw ownerError;
  if (owned?.length) return NextResponse.json({ ok: true, linked: 0 });

  // No session found — check inquiries table for matching email
  const { data: inquiry, error: inquiryError } = await admin
    .from("inquiries")
    .select("id,name,email,session_type,session_date,date_in_mind,location,school,booking_confirmed,preferred_time,created_at")
    .ilike("email", escapeIlikePattern(email))
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<InquirySeedRow>();

  if (inquiryError) throw inquiryError;
  const sessionRow = inquiry
    ? buildClientSessionInsertSeed(userId, inquiry)
    : {
        client_user_id: userId,
        client_email: email,
        client_name: null,
        current_status: "inquiry_received",
      };
  if (!sessionRow) {
    return NextResponse.json({ error: "Inquiry email is invalid." }, { status: 400 });
  }

  const { error } = await admin.from(CLIENT_SESSION_TABLE).insert(sessionRow);
  if (error) throw error;

  return NextResponse.json({ ok: true, created: true, fromInquiry: !!inquiry });
}
