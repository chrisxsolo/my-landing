"use client";
import { useState, useEffect, useMemo, useDeferredValue } from "react";
import { journalSnippet } from "@/lib/blog/journalSnippet";
import { reviewArticle, linkEdit, type Story, type Destination } from "@/lib/blog/review";
import { T } from "./adminTheme";
import { btn } from "./content-engine/[id]/ui";
import type { BlogPost } from "./blog/BlogPostList";
import type { DraftFormFields } from "./blog/saveBlogDraft";
import { JournalDashboard } from "./JournalDashboard";

const GUIDE_API = "/api/admin/journal-review";
type Library = { guides: Destination[]; posts: BlogPost[] };
const requests = new Map<string, Promise<Library>>();
function loadLibrary(path: string) {
  const current = requests.get(path);
  if (current) return current;
  const request = fetch(path)
    .then(async (res) => {
      if (!res.ok) throw new Error("Could not load journal relationships.");
      return res.json() as Promise<Library>;
    })
    .finally(() => {
      requests.delete(path);
    });
  requests.set(path, request);
  return request;
}
function useLibrary(guidesOnly: boolean) {
  const [data, setData] = useState<Library>({ guides: [], posts: [] });
  const [error, setError] = useState(false);
  const [tick, retry] = useState(0);
  useEffect(() => {
    let active = true;
    loadLibrary(GUIDE_API + (guidesOnly ? "?guidesOnly=1" : ""))
      .then((d) => {
        if (active) {
          setData(d);
          setError(false);
        }
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [tick, guidesOnly]);
  return { data, error, reload: () => retry((t) => t + 1) };
}

function SearchPreview({ story }: { story: Story }) {
  const [phone, setPhone] = useState(false);
  const snippet = journalSnippet(story);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <strong>Search preview</strong>
        {["Desktop", "Mobile"].map((mode, i) => (
          <button
            key={mode}
            type="button"
            aria-pressed={phone === !!i}
            style={btn(phone === !!i)}
            onClick={() => setPhone(!!i)}
          >
            {mode}
          </button>
        ))}
      </div>
      <div style={{ maxWidth: phone ? 340 : 610, overflowWrap: "anywhere", paddingBlock: 10 }}>
        <div className="truncate" style={{ color: T.inkSoft }}>
          www.soloxsnaps.com › blog › {story.slug}
        </div>
        <div className="line-clamp-2" style={{ color: T.link, fontSize: 20 }}>
          {snippet.title || "Article title"} | SoloXSnaps
        </div>
        <div className={phone ? "line-clamp-3" : "line-clamp-2"}>{snippet.description}</div>
      </div>
      <p style={{ color: T.inkSoft }}>Search engines may show a different title or snippet.</p>
    </div>
  );
}

type AssistantProps = { story: Story; posts?: BlogPost[]; onBody?: (body: string) => void };
export function JournalAssistant({ story, posts, onBody }: AssistantProps) {
  const { data, error, reload } = useLibrary(!!posts);
  const [excluded, setExcluded] = useState<string[]>([]);
  const deferred = useDeferredValue(story);
  const r = useMemo(
    () => reviewArticle(deferred, posts ?? data.posts ?? [], data.guides ?? [], excluded),
    [deferred, posts, data, excluded],
  );
  const groups: [string, string[], string][] = [
    ["Critical", r.critical, T.red],
    ["Recommended", r.recommended, T.amber],
    ["Optional", r.optional, T.inkSoft],
    ["Complete", r.complete, T.green],
  ];
  return (
    <section
      style={{
        color: T.ink,
        background: T.panelSolid,
        padding: 16,
        borderRadius: 12,
        fontSize: 14,
        lineHeight: 1.55,
        overflowWrap: "anywhere",
        minWidth: 0,
      }}
    >
      <SearchPreview story={deferred} />
      {error && (
        <button style={btn()} type="button" onClick={reload}>
          Library unavailable · Retry
        </button>
      )}
      <h3 className="mt-4 mb-2 font-semibold">Editorial review</h3>
      {groups.map(([label, items, color]) => (
        <details key={label} open={label === "Critical" && items.length > 0}>
          <summary className="min-h-11 py-2 cursor-pointer" style={{ color }}>
            {label} · {items.length}
          </summary>
          <ul className="list-disc pl-5 pb-2">
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </details>
      ))}
      {r.overlap.length > 0 && (
        <p>
          Compare the client question or point of view with {r.overlap.map((p) => p.title).join(" · ")}. Similar topics
          can still tell distinct stories.
        </p>
      )}
      {onBody &&
        r.suggestions.map((s) => (
          <div
            key={s.path}
            className="flex flex-wrap items-center gap-2 py-2"
            style={{ borderTop: "1px solid " + T.border }}
          >
            <span className="min-w-0 flex-1 basis-52">
              “{s.anchor}” →{" "}
              <a style={{ color: T.link }} href={s.path} target="_blank" rel="noopener">
                {s.label}
              </a>
            </span>
            <button
              type="button"
              disabled={story.body !== deferred.body}
              style={btn()}
              onClick={() => onBody(linkEdit(story.body, s))}
            >
              Insert link
            </button>
            <button type="button" style={btn()} onClick={() => setExcluded([...excluded, s.path])}>
              Skip
            </button>
          </div>
        ))}
      {!!excluded.length && (
        <button style={btn()} type="button" onClick={() => setExcluded([])}>
          Show skipped suggestions
        </button>
      )}
    </section>
  );
}
export function BlogAssistant(p: {
  form: DraftFormFields;
  posts: BlogPost[];
  postId: number | null;
  cover: string | null;
  alt: string;
  onBody: (body: string) => void;
  gallery?: string[];
}) {
  const story = {
    ...p.form,
    id: p.postId ?? undefined,
    cover_image_url: p.cover,
    cover_image_alt: p.alt,
    extra_image_urls: p.gallery?.map((_, i) => String(i)),
    extra_image_alts: p.gallery,
  };
  return <JournalAssistant key={p.postId ?? "draft"} story={story} posts={p.posts} onBody={p.onBody} />;
}
export function BlogHealth(p: { posts: BlogPost[]; publishedSlug: string | null; onEdit: (post: BlogPost) => void }) {
  return <JournalDashboard {...p} />;
}
