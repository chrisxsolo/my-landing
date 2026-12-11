import { SITE_URL } from "@/lib/seo/siteMetadata";

export type SearchRow = { keys: string[]; clicks: number; impressions: number; position: number; ctr: number };
export type SearchData =
  | { connected: false }
  | {
      connected: true;
      startDate: string;
      endDate: string;
      web: SearchRow[];
      image: SearchRow[];
      previous: SearchRow[];
      queries: SearchRow[];
    };
type Period = { startDate: string; endDate: string };
export function searchPeriods(today: string): Period[] {
  const daysAgo = (days: number) =>
    new Date(Date.parse(today + "T12:00:00Z") - days * 86400000).toISOString().slice(0, 10);
  return [3, 31].map((d) => ({ startDate: daysAgo(d + 27), endDate: daysAgo(d) }));
}
async function query(
  token: string,
  period: Period,
  type: "web" | "image",
  dimensions = ["page"],
): Promise<SearchRow[]> {
  const site = encodeURIComponent(process.env.GSC_SITE_URL || SITE_URL + "/");
  const response = await fetch("https://www.googleapis.com/webmasters/v3/sites/" + site + "/searchAnalytics/query", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({
      ...period,
      type,
      dimensions,
      rowLimit: 500,
      dataState: "final",
      dimensionFilterGroups: [
        { filters: [{ dimension: "page", operator: "contains", expression: SITE_URL + "/blog/" }] },
      ],
    }),
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) throw new Error("Search Console returned HTTP " + response.status);
  return (await response.json()).rows ?? [];
}

let cache: { until: number; value: SearchData } | undefined;
export async function journalSearch(): Promise<SearchData> {
  const {
    GSC_REFRESH_TOKEN: refresh_token,
    GOOGLE_CLIENT_ID: client_id,
    GOOGLE_CLIENT_SECRET: client_secret,
  } = process.env;
  if (!refresh_token || !client_id || !client_secret) return { connected: false };
  if (cache && cache.until > Date.now()) return cache.value;
  const credentials = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id, client_secret, refresh_token, grant_type: "refresh_token" }),
    signal: AbortSignal.timeout(7000),
    cache: "no-store",
    redirect: "error",
  });
  if (!credentials.ok) throw new Error("Search Console authorization needs attention.");
  const token = (await credentials.json()).access_token;
  if (!token) throw new Error("Search Console access unavailable.");
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [current, last] = searchPeriods(today);
  const [web, image, previous, queries] = await Promise.all([
    query(token, current, "web"),
    query(token, current, "image"),
    query(token, last, "web"),
    query(token, current, "web", ["page", "query"]),
  ]);
  const value: SearchData = { connected: true, ...current, web, image, previous, queries };
  cache = { value, until: Date.now() + 3600000 };
  return value;
}
