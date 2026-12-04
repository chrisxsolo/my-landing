// ─────────────────────────────────────────────────────────────────────────────
// /api/inquiry-follow-ups/worker — the 48-hour follow-up tick.
//
// GET  — bearer CRON_SECRET. Called every 15 minutes by pg_cron (migration
//        20261204000001), reusing the publication worker's Vault credentials.
// POST — admin cookie (or the bearer): "Run now" from /admin/follow-ups.
//
// Creates Gmail DRAFTS only. It never sends and never marks mail read; the
// Gmail client it uses refuses every write except drafts.create.
//
// Fails closed three ways: no CRON_SECRET means no bearer is trusted, preview
// deployments refuse to run (they share the production database), and with
// the switch off a tick only re-checks drafts that already exist.
// ─────────────────────────────────────────────────────────────────────────────
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/requireAdmin";
import { runFollowUps } from "@/lib/inquiryFollowUp/run";
import { createRunDeps, GmailNotConnected } from "@/lib/inquiryFollowUp/service";
import { isMissingTable } from "@/lib/inquiryFollowUp/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const CRON_SECRET = process.env.CRON_SECRET ?? "";

function hasCronAuth(req: NextRequest): boolean {
  if (!CRON_SECRET) return false;
  return req.headers.get("authorization") === `Bearer ${CRON_SECRET}`;
}

async function tick(): Promise<NextResponse> {
  if (process.env.VERCEL_ENV === "preview") {
    return NextResponse.json({ error: "preview deployments do not run follow-ups" }, { status: 409 });
  }
  try {
    const summary = await runFollowUps(await createRunDeps(), { mode: "live" });
    return NextResponse.json(summary);
  } catch (error) {
    if (error instanceof GmailNotConnected) {
      return NextResponse.json({ error: "Gmail is not connected" }, { status: 503 });
    }
    if (isMissingTable(error as { code?: string; message?: string })) {
      return NextResponse.json({ error: "migration 20261204000001 is not applied", pendingMigration: true }, { status: 503 });
    }
    console.error("[follow-up] worker failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "worker failed" }, { status: 500 });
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
