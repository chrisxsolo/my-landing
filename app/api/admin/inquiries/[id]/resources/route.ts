import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/requireAdmin";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { parseInquiryId } from "@/lib/adminInquiryValidation";
import { todayInClientSessionTimeZone } from "@/lib/clientSessions";
import { loadClientResources } from "@/lib/clientResources";

export const dynamic = "force-dynamic";
const INQUIRIES_TABLE = "inquiries";
const headers = { "Cache-Control": "private, no-store" };

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const denied = requireAdmin(req);
  if (denied) return denied;
  const id = parseInquiryId((await context.params).id);
  if (!id.ok)
    return NextResponse.json({ error: id.error }, { status: 400, headers });
  try {
    const db = createSupabaseServerClient();
    const inquiry = await db
      .from(INQUIRIES_TABLE)
      .select("id")
      .eq("id", id.data)
      .maybeSingle();
    if (inquiry.error) throw inquiry.error;
    if (!inquiry.data)
      return NextResponse.json(
        { error: "Client inquiry not found." },
        { status: 404, headers },
      );
    return NextResponse.json(
      await loadClientResources(db, id.data, todayInClientSessionTimeZone()),
      { headers },
    );
  } catch (error) {
    console.error("[client-resources] Could not load linked documents", error);
    return NextResponse.json(
      { error: "Could not load this client's documents. Please retry." },
      { status: 500, headers },
    );
  }
}
