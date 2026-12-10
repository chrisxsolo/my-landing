// Retries queued studio signed-copy emails; never signs or changes contract terms.
import { NextRequest, NextResponse } from "next/server";
import { todayInClientSessionTimeZone } from "@/lib/clientSessions";
import { runContractSignedCopyWorker } from "@/lib/contracts/signedNotification";
import { siteOriginFor } from "@/lib/invoices/origin";
import { requireAdmin } from "@/lib/requireAdmin";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
function cronAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  return Boolean(secret && req.headers.get("authorization") === `Bearer ${secret}`);
}
async function tick(req: NextRequest) {
  if (process.env.VERCEL_ENV === "preview") return NextResponse.json({ error: "Preview deployments do not send contract notices." }, { status: 409 });
  try {
    return NextResponse.json(await runContractSignedCopyWorker({ db: createSupabaseServerClient(), today: todayInClientSessionTimeZone(), origin: siteOriginFor(req) }));
  } catch (error) {
    console.error("[contracts] notification worker failed", error instanceof Error ? error.message : "error");
    return NextResponse.json({ error: "Worker failed" }, { status: 500 });
  }
}
export async function GET(req: NextRequest) {
  if (!cronAuthorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return tick(req);
}
export async function POST(req: NextRequest) {
  if (!cronAuthorized(req)) { const deny = requireAdmin(req); if (deny) return deny; }
  return tick(req);
}
