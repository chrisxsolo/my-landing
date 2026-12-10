// /api/invoice-payment-reports/worker — re-sends studio notices that failed.
//
// GET  — bearer CRON_SECRET. Called by pg_cron (migration 20261209000003) only
//        when a notice is actually due, reusing the publication worker's Vault
//        credentials.
// POST — admin cookie (or the bearer), to run a tick by hand.
//
// A notice is first sent the moment a client's report is saved; this picks up
// the ones that failed or never finished. It emails the studio and nobody
// else, and it changes no invoice, payment or booking.
//
// Fails closed: no CRON_SECRET means no bearer is trusted, and preview
// deployments refuse to run (they share the production database).

import { NextRequest, NextResponse } from "next/server";
import { runPaymentReportNoticeWorker } from "@/lib/invoices/paymentReportNotifications";
import { requireAdmin } from "@/lib/requireAdmin";
import { createSupabaseServerClient } from "@/lib/supabaseServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CRON_SECRET = process.env.CRON_SECRET ?? "";

function hasCronAuth(req: NextRequest): boolean {
  if (!CRON_SECRET) return false;
  return req.headers.get("authorization") === `Bearer ${CRON_SECRET}`;
}

async function tick(): Promise<NextResponse> {
  if (process.env.VERCEL_ENV === "preview") {
    return NextResponse.json({ error: "preview deployments do not send payment report notices" }, { status: 409 });
  }
  try {
    return NextResponse.json(await runPaymentReportNoticeWorker(createSupabaseServerClient()));
  } catch (error) {
    console.error("[invoices] payment report notice worker failed:", error instanceof Error ? error.message : "error");
    return NextResponse.json({ error: "worker failed" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  if (!hasCronAuth(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return tick();
}

export async function POST(req: NextRequest) {
  if (!hasCronAuth(req)) {
    const deny = requireAdmin(req);
    if (deny) return deny;
  }
  return tick();
}
