// Public, FAIL-CLOSED visitor-session intake (mirrors /api/track-event §10):
// production-only, bot-UA filter, admin-cookie skip, rate-limited, small body
// cap, allowlist-normalized. Always 202 — the beacon never learns why it dropped.
//
// Upsert semantics keep FIRST-TOUCH attribution: landing_page, first_referrer,
// and utm_* are written once (insert) and never overwritten; only latest_referrer
// and last_seen_at refresh on return visits.
import { NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { campaignLabel } from "@/lib/attribution/campaign";
import { rateLimit } from "@/lib/rateLimit";
import {
  isLikelyBot, normalizeVisitorId, normalizeEventPath, normalizeReferrer,
} from "@/lib/contentEngine/trackEventRules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1024;

function acceptedResponse() {
  return Response.json({ ok: true }, { status: 202 });
}

export async function POST(req: NextRequest) {
  if (process.env.VERCEL_ENV !== "production") return acceptedResponse();          // fail closed off-prod
  if (isLikelyBot(req.headers.get("user-agent"))) return acceptedResponse();       // bots dropped
  if (req.cookies.get("admin_session")?.value) return acceptedResponse();          // admin visits skipped

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!rateLimit(`visitor:${ip}`, 30, 60_000).ok) return acceptedResponse();

  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return acceptedResponse();
  }
  if (raw.length === 0 || raw.length > MAX_BODY_BYTES) return acceptedResponse();

  try {
    const body = JSON.parse(raw) as Record<string, unknown>;
    const id = normalizeVisitorId(body.id);
    if (!id) return acceptedResponse(); // no valid visitor key → nothing to upsert

    const referrer = normalizeReferrer(typeof body.referrer === "string" ? body.referrer : "");
    const landingPage = normalizeEventPath(typeof body.landingPage === "string" ? body.landingPage : "");
    if (!landingPage) return acceptedResponse();
    const client = createSupabaseAdminClient();

    // Insert-if-new (first touch). on-conflict-do-nothing preserves the original
    // landing page, first referrer, and campaign tags.
    const insert = await client
      .from("visitor_sessions")
      .upsert(
        {
          anonymous_session_id: id,
          landing_page: landingPage,
          first_referrer: referrer,
          latest_referrer: referrer,
          utm_source: campaignLabel(body.utmSource),
          utm_medium: campaignLabel(body.utmMedium),
          utm_campaign: campaignLabel(body.utmCampaign),
          utm_content: campaignLabel(body.utmContent),
        },
        { onConflict: "anonymous_session_id", ignoreDuplicates: true },
      );

    if (insert.error) throw insert.error;

    // Refresh recency + most-recent referrer on every visit (new or returning).
    const update = await client
      .from("visitor_sessions")
      .update({ latest_referrer: referrer, last_seen_at: new Date().toISOString() })
      .eq("anonymous_session_id", id);
    if (update.error) throw update.error;
  } catch {
    console.error("track-visitor failed");
  }
  return acceptedResponse();
}
