// Full-funnel attribution builder. Joins visitor_sessions → inquiries
// (anonymous_session_id) → payments (inquiry_id), plus content_events for the
// funnel-depth metrics, and produces every "what created the money" report.
//
// Pure and framework-free: the API route fetches rows, this turns them into a
// report, and the tab renders it.

import { detectSchoolKey, schoolLabel } from "@/lib/revenue/schools";
import { normalizeEventPath } from "@/lib/contentEngine/trackEventRules";
import { campaignLabel } from "./campaign";
import { classifyChannel, inferSource, isInstagramSource } from "./channels";
import type {
  AttributionReport, Confidence, DimensionRow, FunnelEventLite,
  InquiryLite, PaymentLite, SourceRow, VisitorSessionRow,
} from "./types";

const DAY_MS = 86_400_000;
const BLOG_PATH = /^\/blog\/(?!category(\/|$))[a-z0-9-]+$/;

function isActiveRevenue(p: PaymentLite): boolean {
  return p.status === "active" && p.amount_cents > 0;
}

// Per-inquiry enrichment: source + confidence + revenue + key dates.
interface EnrichedInquiry {
  id: number;
  confidence: Confidence;
  sourceKey: string;
  sourceLabel: string;
  landingPage: string | null;
  utmCampaign: string | null;
  isInstagram: boolean;
  schoolKey: string;
  firstSeenAt: string | null;
  firstPaidAt: string | null;
  revenueCents: number;
  booked: boolean;
}

function enrichInquiry(
  inq: InquiryLite,
  session: VisitorSessionRow | null,
  revenueCents: number,
  firstPaidAt: string | null,
): EnrichedInquiry {
  let confidence: Confidence;
  let sourceKey: string;
  let sourceLabel: string;

  if (session) {
    const ch = classifyChannel(session);
    confidence = "tracked";
    sourceKey = ch.key;
    sourceLabel = ch.label;
  } else {
    const guess = inferSource(inq.message);
    if (guess) {
      confidence = "inferred";
      sourceKey = guess.key;
      sourceLabel = guess.label;
    } else {
      confidence = "none";
      sourceKey = "unattributed";
      sourceLabel = "Unattributed (pre-tracking)";
    }
  }

  return {
    id: inq.id,
    confidence,
    sourceKey,
    sourceLabel,
    landingPage: normalizeEventPath(session?.landing_page),
    utmCampaign: campaignLabel(session?.utm_campaign ?? null),
    isInstagram: session ? isInstagramSource(session) : false,
    schoolKey: detectSchoolKey(inq),
    firstSeenAt: session?.first_seen_at ?? null,
    firstPaidAt,
    revenueCents,
    booked: revenueCents > 0 || inq.payment_status === "paid",
  };
}

function sortByRevenue<T extends { revenueCents: number; inquiries: number }>(rows: T[]): T[] {
  return rows.sort((a, b) => b.revenueCents - a.revenueCents || b.inquiries - a.inquiries);
}

// Accumulate inquiries/booked/revenue into keyed dimension rows.
function dimension(
  enriched: EnrichedInquiry[],
  keyOf: (e: EnrichedInquiry) => string | null,
  labelOf: (key: string) => string,
): DimensionRow[] {
  const map = new Map<string, DimensionRow>();
  for (const e of enriched) {
    const key = keyOf(e);
    if (key == null) continue;
    const row = map.get(key) ?? { key, label: labelOf(key), inquiries: 0, booked: 0, revenueCents: 0 };
    row.inquiries += 1;
    if (e.booked) row.booked += 1;
    row.revenueCents += e.revenueCents;
    map.set(key, row);
  }
  return sortByRevenue([...map.values()]);
}

export function realInquiries(rows: InquiryLite[]): InquiryLite[] {
  return [...new Map(rows.filter((row) => !row.is_practice).map((row) => [row.id, row])).values()];
}

type AttributionInput = {
  inquiries: InquiryLite[];
  payments: PaymentLite[];
  sessions: VisitorSessionRow[];
  events: FunnelEventLite[];
};

function groupedRevenue(input: AttributionInput) {
  const { payments, sessions } = input;
  const inquiries = realInquiries(input.inquiries);
  const practice = new Set(input.inquiries.filter((row) => row.is_practice).map((row) => row.id));
  const counted = new Set<number>();
  const sessionById = new Map(sessions.map((s) => [s.anonymous_session_id, s]));

  // Revenue + earliest payment date, grouped by inquiry.
  const revenueByInquiry = new Map<number, number>();
  const firstPaidByInquiry = new Map<number, string>();
  let totalRevenueCents = 0;
  for (const p of payments) {
    if (!isActiveRevenue(p) || p.is_practice || (p.inquiry_id != null && practice.has(p.inquiry_id))) continue;
    if (p.id != null && counted.has(p.id)) continue;
    if (p.id != null) counted.add(p.id);
    totalRevenueCents += p.amount_cents;
    if (p.inquiry_id == null) continue;
    revenueByInquiry.set(p.inquiry_id, (revenueByInquiry.get(p.inquiry_id) ?? 0) + p.amount_cents);
    const prev = firstPaidByInquiry.get(p.inquiry_id);
    if (p.paid_at && (!prev || Date.parse(p.paid_at) < Date.parse(prev))) firstPaidByInquiry.set(p.inquiry_id, p.paid_at);
  }

  const enriched = inquiries.map((inq) =>
    enrichInquiry(
      inq,
      inq.anonymous_session_id ? sessionById.get(inq.anonymous_session_id) ?? null : null,
      revenueByInquiry.get(inq.id) ?? 0,
      firstPaidByInquiry.get(inq.id) ?? null,
    ),
  );

  return { enriched, inquiries, totalRevenueCents };
}

function dimensions(enriched: EnrichedInquiry[]) {
  // ── by source (inquiries + booking rate + revenue), split by confidence ─────
  const sourceMap = new Map<string, SourceRow>();
  for (const e of enriched) {
    const key = `${e.confidence}:${e.sourceKey}`;
    const label = e.confidence === "inferred" ? `${e.sourceLabel} (inferred)` : e.sourceLabel;
    const row = sourceMap.get(key)
      ?? { key, label, confidence: e.confidence, inquiries: 0, booked: 0, bookingRate: 0, revenueCents: 0 };
    row.inquiries += 1;
    if (e.booked) row.booked += 1;
    row.revenueCents += e.revenueCents;
    sourceMap.set(key, row);
  }
  const bySource = [...sourceMap.values()]
    .map((r) => ({ ...r, bookingRate: r.inquiries ? r.booked / r.inquiries : 0 }))
    .sort((a, b) => b.revenueCents - a.revenueCents || b.inquiries - a.inquiries);

  // ── revenue by landing page / school / blog post / IG campaign ──────────────
  const byLandingPage = dimension(enriched, (e) => e.landingPage, (k) => k);
  const bySchool = dimension(enriched, (e) => e.schoolKey, (k) => schoolLabel(k));
  const byBlogPost = byLandingPage.filter((r) => BLOG_PATH.test(r.key));
  const byInstagramCampaign = dimension(
    enriched,
    (e) => (e.isInstagram && e.utmCampaign ? e.utmCampaign : null),
    (k) => k,
  );

  // ── average days from first visit to (first) payment ────────────────────────
  const dayGaps: number[] = [];
  for (const e of enriched) {
    if (!e.firstSeenAt || !e.firstPaidAt) continue;
    const gap = (new Date(e.firstPaidAt).getTime() - new Date(e.firstSeenAt).getTime()) / DAY_MS;
    if (gap >= 0) dayGaps.push(gap);
  }
  const avgDaysFirstVisitToPayment = dayGaps.length
    ? dayGaps.reduce((a, b) => a + b, 0) / dayGaps.length
    : null;

  return { bySource, byLandingPage, bySchool, byBlogPost, byInstagramCampaign, avgDaysFirstVisitToPayment };
}

function funnel(inquiries: InquiryLite[], events: FunnelEventLite[]) {
  // ── pages viewed before an inquiry (per tracked inquiry, avg) ───────────────
  const pageViewsBySession = new Map<string, number[]>(); // session → page_view timestamps
  const firstCompletion = new Map<string, number>();
  const lastSubmission = new Map<string, number>();
  for (const ev of events) {
    const sid = ev.anonymous_session_id;
    const time = Date.parse(ev.viewed_at);
    if (!sid || !Number.isFinite(time)) continue;
    if (ev.event_type === "page_view") {
      const list = pageViewsBySession.get(sid) ?? [];
      list.push(time);
      pageViewsBySession.set(sid, list);
    } else if (ev.event_type === "estimator_complete") {
      firstCompletion.set(sid, Math.min(firstCompletion.get(sid) ?? Infinity, time));
    } else if (ev.event_type === "inquiry_submit") {
      lastSubmission.set(sid, Math.max(lastSubmission.get(sid) ?? -Infinity, time));
    }
  }
  const pageCounts: number[] = [];
  for (const inq of inquiries) {
    const sid = inq.anonymous_session_id;
    if (!sid) continue;
    const views = pageViewsBySession.get(sid);
    if (!views) continue;
    const created = Date.parse(inq.created_at);
    const before = views.filter((t) => t <= created).length;
    pageCounts.push(before);
  }
  const pagesViewedBeforeInquiry = pageCounts.length
    ? pageCounts.reduce((a, b) => a + b, 0) / pageCounts.length
    : null;

  // ── estimator completion → inquiry conversion ───────────────────────────────
  let convertedToInquiry = 0;
  for (const [sid, completed] of firstCompletion) {
    if ((lastSubmission.get(sid) ?? -Infinity) >= completed) convertedToInquiry += 1;
  }
  const estimatorCompletions = firstCompletion.size;

  return {
    pagesViewedBeforeInquiry,
    estimatorToInquiry: {
      estimatorCompletions,
      convertedToInquiry,
      rate: estimatorCompletions ? convertedToInquiry / estimatorCompletions : null,
    },
  };
}

export function buildAttributionReport(input: AttributionInput): AttributionReport {
  const { enriched, inquiries, totalRevenueCents } = groupedRevenue(input);
  // ── totals ──────────────────────────────────────────────────────────────────
  const tracked = enriched.filter((e) => e.confidence === "tracked").length;
  const inferred = enriched.filter((e) => e.confidence === "inferred").length;
  const unattributed = enriched.filter((e) => e.confidence === "none").length;
  const attributedRevenueCents = enriched
    .filter((e) => e.confidence !== "none")
    .reduce((sum, e) => sum + e.revenueCents, 0);

  return {
    totals: {
      inquiries: enriched.length,
      tracked,
      inferred,
      unattributed,
      bookedInquiries: enriched.filter((e) => e.booked).length,
      attributedRevenueCents,
      unattributedRevenueCents: totalRevenueCents - attributedRevenueCents,
      totalRevenueCents,
    },
    ...dimensions(enriched),
    ...funnel(inquiries, input.events),
  };
}
