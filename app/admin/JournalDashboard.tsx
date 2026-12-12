"use client";
import { PT, dateForDisplay } from "@/lib/pacific";
import { useState, useEffect, useMemo } from "react";
import { reviewLibrary, type Destination } from "@/lib/blog/review";
import type { BlogPost } from "./blog/BlogPostList";
import { JournalSearch } from "./JournalSearch";
import { T } from "./adminTheme";
import { btn, card, sectionTitle } from "./content-engine/[id]/ui";

type Health = { post_id: number; status: string; checked_at: string | null; issues: string[] };
type Stats = { path: string; views: number; clicks: number };
type Report = {
  assetCount: number;
  posts: BlogPost[];
  guides: Destination[];
  checks: Health[];
  stats: Stats[];
  unused: number;
  untagged: number;
};
type Props = { posts?: BlogPost[]; publishedSlug?: string | null; onEdit?: (post: BlogPost) => void };
const API = "/api/admin/journal-review";
const states: Record<string, string> = {
  verified: "Verified",
  checking: "Checking",
  pending: "Awaiting check",
  warnings: "Published with warnings",
  failed: "Verification failed",
};
const sections = ["Refresh queue", "Topics", "Link opportunities", "Photographs", "Performance"];
export function JournalDashboard(p: Props) {
  const [open, setOpen] = useState(false);
  return (
    <section style={{ ...card, color: T.ink, fontSize: 14, lineHeight: 1.55, overflowWrap: "anywhere" }}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="w-full text-left flex flex-wrap items-center justify-between gap-2 min-h-11"
      >
        <span style={{ ...sectionTitle, margin: 0 }}>Journal health & opportunities</span>
        <span style={{ color: T.link }}>{open ? "Close review" : "Review articles →"}</span>
      </button>
      {p.publishedSlug && (
        <p role="status">Publication checks run in the background. Open the review to see results.</p>
      )}
      {open && <Review {...p} />}
    </section>
  );
}

function Review(p: Props) {
  const [data, setData] = useState<Report>();
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    fetch(API + "?report=1")
      .then(async (r) => {
        if (!r.ok) throw new Error("Could not load the review.");
        const result = await r.json();
        if (active) {
          setData(result);
          setError("");
          setBusy(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message);
          setBusy(null);
        }
      });
    return () => {
      active = false;
    };
  }, [refresh, p.posts]);
  async function retry(id: number) {
    if (busy) return;
    setBusy(id);
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw new Error("Could not queue this article. Refresh and retry.");
      setRefresh((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 py-3">
        <span style={{ color: T.inkSoft }}>
          Checks cover publication. Google indexing is separate. Counts cover links in article copy.
        </span>
        <button style={btn()} type="button" disabled={busy !== null} onClick={() => setRefresh((n) => n + 1)}>
          Refresh results
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {data ? (
        <Results {...p} data={data} retry={retry} busy={busy} />
      ) : (
        !error && <p role="status">Loading stories…</p>
      )}
    </>
  );
}
type ResultsProps = Props & { data: Report; retry: (id: number) => void; busy: number | null };
function Results({ data, onEdit, busy, retry }: ResultsProps) {
  const [section, setSection] = useState(0);
  const [topic, setTopic] = useState("");
  const rows = useMemo(() => reviewLibrary(data.posts, data.guides), [data]);
  const topics = new Map<string, number>(
    ["grads", "couples", "families", "portraits", "maternity", "events"].map((name) => [name, 0]),
  );
  const labels = (r: (typeof rows)[number]) => [
    r.service ?? "Other",
    ...r.places.flatMap((p) => [p.name, ...(p.region ? [p.region] : [])]),
  ];
  for (const r of rows) for (const name of new Set(labels(r))) topics.set(name, (topics.get(name) ?? 0) + 1);
  const highest = Math.max(1, ...topics.values());
  const checkFor = (id?: number) => data.checks.find((c) => c.post_id === id);
  const rank = (r: (typeof rows)[number]) =>
    (checkFor(r.post.id)?.issues.length ? 100 : 0) +
    r.critical.length * 20 +
    r.recommended.length * 2 +
    Number(!r.incoming.length);
  const filtered = rows.filter((r) =>
    section === 1 ? !topic || labels(r).includes(topic) : section === 2 ? r.suggestions.length : true,
  );
  const used = data.posts.flatMap((p) => [p.cover_image_url, ...(p.extra_image_urls ?? [])]).filter(Boolean);
  return (
    <>
      <div className="flex flex-wrap gap-2 mb-4">
        {sections.map((s, i) => (
          <button
            key={s}
            type="button"
            style={btn(i === section)}
            aria-pressed={i === section}
            onClick={() => setSection(i)}
          >
            {s}
          </button>
        ))}
      </div>
      {section === 1 && (
        <div className="mb-4">
          <p>
            Select a service or place to see its supporting stories. Empty topics may need a firsthand client guide.
          </p>
          {[...topics].map(([name, count]) => (
            <button
              key={name}
              className="grid min-h-11 items-center gap-3 w-full text-left"
              type="button"
              aria-pressed={topic === name}
              style={{ gridTemplateColumns: "minmax(0,1fr) 35% 3ch", color: topic === name ? T.amber : T.ink }}
              onClick={() => setTopic(topic === name ? "" : name)}
            >
              {name}
              <span style={{ background: T.inset }}>
                <span
                  style={{ display: "block", height: 6, background: T.amber, width: (count / highest) * 100 + "%" }}
                />
              </span>
              {count}
            </button>
          ))}
        </div>
      )}
      {(data.posts.length >= 500 || data.assetCount >= 1000) && (
        <p role="status">
          Review limited to the latest 500 articles and up to 1,000 journal photos. Counts may be partial.
        </p>
      )}
      {section === 3 && (
        <p>
          {used.length} placements · {used.length - new Set(used).size} repeated URLs · {data.unused} journal library
          photos outside live articles · {data.untagged} without library alt text
        </p>
      )}
      {section === 4 && <JournalSearch />}
      {section === 4 && (
        <p>Last 28 days of recorded page views and calls to action. Clicks do not establish bookings.</p>
      )}
      {!filtered.length && <p>No matching stories.</p>}
      {filtered
        .sort((a, b) => rank(b) - rank(a))
        .map((r) => (
          <StoryResult
            key={r.post.id}
            r={r}
            check={checkFor(r.post.id)}
            data={data}
            onEdit={onEdit}
            busy={busy}
            retry={retry}
            section={section}
          />
        ))}
    </>
  );
}

type StoryProps = ResultsProps & { r: ReturnType<typeof reviewLibrary>[number]; check?: Health; section: number };
function StoryResult({ r, check, data, onEdit, busy, retry, section }: StoryProps) {
  const p = r.post as BlogPost,
    stats = data.stats.find((s) => s.path === "/blog/" + p.slug);
  const date = p.content_modified_at || p.published_at;
  return (
    <details key={p.id} style={{ borderTop: "1px solid " + T.border, paddingBlock: 10 }}>
      <summary className="cursor-pointer py-2 min-h-11">
        <strong>{p.title}</strong>
        <span className="block" style={{ color: check?.issues.length ? T.amber : T.inkSoft }}>
          {section === 4
            ? stats
              ? stats.views + " views · " + stats.clicks + " CTA clicks"
              : "No recorded events"
            : [
                states[check?.status ?? "pending"],
                r.incoming.length + " incoming",
                r.links.length + " outgoing",
                r.suggestions.length + " suggestions",
              ].join(" · ")}
        </span>
      </summary>
      <p>
        Content dated {dateForDisplay(date).toLocaleDateString("en-US", { timeZone: PT })} ·{" "}
        {check?.checked_at ? "Checked " + new Date(check.checked_at).toLocaleString() : "Awaiting verification"}
      </p>
      <ul className="pl-5 list-disc my-2">
        {[...(check?.issues ?? []), ...r.critical, ...r.recommended].map((msg, i) => (
          <li key={i}>{msg}</li>
        ))}
        {!r.incoming.length && <li>No other journal body links here. Review related stories before adding links.</li>}
        {r.incoming.length > 0 && <li>Linked from {r.incoming.join(" · ")}</li>}
        {r.overlap.length > 0 && <li>Compare intent with {r.overlap.map((x) => x.title).join(" · ")}</li>}
        {r.suggestions.map((s) => (
          <li key={s.path}>
            Link “{s.anchor}” to {s.label}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {onEdit ? (
          <button type="button" style={btn(true)} onClick={() => onEdit(p)}>
            Review in editor
          </button>
        ) : (
          <a href={"/admin?tab=blog&post=" + p.id} style={btn(true)}>
            Review in editor
          </a>
        )}
        <button
          type="button"
          disabled={busy !== null || check?.status === "checking" || check?.status === "pending"}
          style={btn()}
          onClick={() => retry(p.id)}
        >
          {busy === p.id ? "Queuing…" : "Recheck live page"}
        </button>
        <a style={btn()} href={"/blog/" + p.slug} target="_blank" rel="noopener">
          Open article
        </a>
      </div>
    </details>
  );
}
