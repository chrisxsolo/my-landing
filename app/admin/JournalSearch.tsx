"use client";
import { useEffect, useState } from "react";
import { T } from "./adminTheme";
import type { SearchData, SearchRow } from "@/lib/blog/journalSearch";
import { btn } from "./content-engine/[id]/ui";

function metrics(row: SearchRow) {
  return (
    row.clicks +
    " clicks · " +
    row.impressions +
    " impressions · " +
    (100 * row.ctr).toFixed(1) +
    "% CTR · position " +
    row.position.toFixed(1)
  );
}
export function JournalSearch() {
  const [data, setData] = useState<SearchData>();
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    fetch("/api/admin/journal-review?search=1")
      .then(async (res) => {
        if (!res.ok) throw new Error("Search Console unavailable");
        const body = await res.json();
        if (active) {
          setData(body);
          setError(false);
        }
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  if (error)
    return (
      <button style={btn()} onClick={() => retry((n) => n + 1)}>
        Search Console unavailable · Retry
      </button>
    );
  if (!data) return <p role="status">Checking Search Console…</p>;
  if (!data.connected)
    return (
      <p className="my-3" style={{ color: T.amber }}>
        Search Console is disconnected. Read-only access is needed for organic and image search reports.
      </p>
    );
  const urls = new Set([...data.web, ...data.image].map((r) => r.keys[0]));
  return (
    <section className="my-4">
      <h3>
        Search Console · {data.startDate} to {data.endDate}
      </h3>
      <p>Up to 500 top rows per report. Queries may be withheld. Web trends compare the prior 28 days.</p>
      {!urls.size && <p>No search rows reported.</p>}
      {[...urls].map((url) => {
        const web = data.web.find((r) => r.keys[0] === url),
          img = data.image.find((r) => r.keys[0] === url);
        const last = data.previous.find((r) => r.keys[0] === url);
        const queries = data.queries.filter((r) => r.keys[0] === url).slice(0, 5);
        return (
          <details key={url}>
            <summary className="min-h-11 py-2 cursor-pointer">{url.split("/blog/")[1]}</summary>
            {web && <p>Web · {metrics(web)}</p>}
            {img && <p>Images · {metrics(img)}</p>}
            {web && last && <p>Previous web period · {metrics(last)}</p>}
            {web && last && web.impressions > last.impressions && web.ctr < last.ctr && (
              <p>More impressions, lower CTR. Compare the snippet with the queries below.</p>
            )}
            {web && last && web.clicks < last.clicks && <p>Fewer clicks. Check seasonality before editing.</p>}
            {web && web.position >= 8 && web.position <= 15 && (
              <p>Check whether the opening answers the top client question.</p>
            )}
            {queries.map((q) => (
              <p key={q.keys[1]}>
                {q.keys[1]} · {q.clicks} clicks{" "}
                {data.queries.some((r) => r.keys[1] === q.keys[1] && r.keys[0] !== url)
                  ? "· Also reaches another page"
                  : ""}
              </p>
            ))}
          </details>
        );
      })}
    </section>
  );
}
