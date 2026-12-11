// First-touch inquiry cohorts and aggregate page visibility are different
// populations. Only page paths and Pacific date windows connect the two.
import { journalSearch, type SearchRow } from "@/lib/blog/journalSearch";
import { CLIENT_SESSION_TIME_ZONE } from "@/lib/clientSessions";
import { normalizeEventPath } from "@/lib/contentEngine/trackEventRules";
import { normalizeService } from "@/lib/revenue/enrich";
import { SITE_URL } from "@/lib/seo/siteMetadata";
import { buildAttributionReport, realInquiries } from "./build";
import type { InquiryLite, PaymentLite, VisitorSessionRow } from "./types";

type Input = { inquiries: InquiryLite[]; payments: PaymentLite[]; sessions: VisitorSessionRow[] };
type Period = { startDate: string; endDate: string };
type Metrics = Omit<SearchRow, "keys">;
const pacific = new Intl.DateTimeFormat("en-CA", {
  timeZone: CLIENT_SESSION_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
});
const DAY = 86_400_000;

function previousPeriod({ startDate, endDate }: Period) {
  const first = Date.parse(startDate);
  const span = Date.parse(endDate) - first + DAY;
  const date = (time: number) => new Date(time).toISOString().slice(0, 10);
  return { startDate: date(first - span), endDate: date(first - DAY) };
}

function journalPath(value: string): string | null {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.origin !== SITE_URL || url.username || url.password) return null;
  const path = normalizeEventPath(url.pathname);
  return path?.startsWith("/blog/") ? path : null;
}

function pageMetrics(rows: SearchRow[]) {
  const pages = new Map<string, Metrics>();
  for (const row of rows) {
    const path = row.keys.length === 1 && journalPath(row.keys[0]);
    if (!path || !Number.isSafeInteger(row.clicks) || row.clicks < 0 ||
      !Number.isSafeInteger(row.impressions) || row.impressions <= 0 || row.clicks > row.impressions ||
      !Number.isFinite(row.position) || row.position < 1) continue;
    const prior = pages.get(path);
    const impressions = (prior?.impressions ?? 0) + row.impressions;
    const clicks = (prior?.clicks ?? 0) + row.clicks;
    const rankSum = (prior ? prior.position * prior.impressions : 0) + row.position * row.impressions;
    pages.set(path, { clicks, impressions, ctr: clicks / impressions, position: rankSum / impressions });
  }
  return pages;
}

function cohort(input: Input, period: Period) {
  const inquiries = realInquiries(input.inquiries).filter((inq) => {
    const date = pacific.format(new Date(inq.created_at));
    return date >= period.startDate && date <= period.endDate;
  });
  // This measure specifically requires ledger evidence. A manual status alone
  // may still contribute to the legacy dashboard's broader booking estimate.
  const report = buildAttributionReport({
    ...input, inquiries: inquiries.map((inq) => ({ ...inq, payment_status: null })), events: [],
  });
  const pages = new Map(report.byBlogPost.map((row) => [row.key, {
    inquiries: row.inquiries, paidInquiries: row.booked, collectedCents: row.revenueCents,
  }]));
  const services = new Map<string, number>();
  for (const inquiry of inquiries) {
    const service = normalizeService(inquiry.session_type, true);
    services.set(service, (services.get(service) ?? 0) + 1);
  }
  return { pages, summary: { ...period, inquiries: inquiries.length, byService: Object.fromEntries(services) } };
}

// Review hints only. Do not calculate SEO conversion from mixed traffic.
function opportunities(web?: Metrics, last?: Metrics) {
  const hints: string[] = [];
  if (web && web.impressions >= 200 && web.ctr < 0.02) hints.push("review-snippet");
  if (web && last && last.impressions >= 200 && web.impressions <= last.impressions * 0.7) {
    hints.push("review-visibility");
  }
  return hints;
}

export async function journalAttribution(input: Input) {
  try {
    const data = await journalSearch();
    if (!data.connected) return { status: "disconnected" };
    const period = { startDate: data.startDate, endDate: data.endDate };
    const current = cohort(input, period);
    const previous = cohort(input, previousPeriod(period));
    const web = pageMetrics(data.web);
    const previousWeb = pageMetrics(data.previous);
    const image = pageMetrics(data.image);
    const paths = new Set([
      ...web.keys(), ...previousWeb.keys(), ...image.keys(), ...current.pages.keys(), ...previous.pages.keys(),
    ]);
    const empty = { inquiries: 0, paidInquiries: 0, collectedCents: 0 };
    return {
      status: "available", timeZone: CLIENT_SESSION_TIME_ZONE, current: current.summary, previous: previous.summary,
      pages: Array.from(paths, (path) => ({
        path, web: web.get(path) ?? null, previousWeb: previousWeb.get(path) ?? null, image: image.get(path) ?? null,
        current: current.pages.get(path) ?? empty, previous: previous.pages.get(path) ?? empty,
        opportunities: opportunities(web.get(path), previousWeb.get(path)),
      })),
    };
  } catch {
    console.error("[admin/attribution] Journal comparison unavailable");
    return { status: "unavailable" };
  }
}
