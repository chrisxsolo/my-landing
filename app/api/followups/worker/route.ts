import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { todayInClientSessionTimeZone } from "@/lib/clientSessions";
import { LIVE_ORIGIN } from "@/lib/invoices/origin";
import { runFollowups } from "@/lib/followups/service";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.VERCEL_ENV !== "production") return NextResponse.json({ error: "Scheduled client emails only run in production." }, { status: 409 });
  try {
    return NextResponse.json(await runFollowups({ db: createSupabaseServerClient(), today: todayInClientSessionTimeZone(), origin: LIVE_ORIGIN }));
  } catch (error) {
    console.error("[client-followups] worker failed:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "The follow-up check could not finish. Existing delivery claims remain held." }, { status: 500 });
  }
}
