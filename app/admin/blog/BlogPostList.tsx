"use client";
import { PT } from "@/lib/pacific";
import { memo, useMemo, useState } from "react";
import { resolvePostCategories } from "@/lib/blog/postCategories";
import { GRAD_LOCATION_OPTIONS, GRAD_SCHOOL_OPTIONS } from "@/lib/portfolioSeoDescription";
import { T } from "../adminTheme";
import BlogPostImages from "../BlogPostImages";
import { control, field, inputStyle } from "./EditorPhotos";

export type BlogPost = {
  id: number; title: string; body: string; published_at: string; slug: string; cover_image_url: string | null;
  extra_image_urls: string[]; category?: string | null; sites?: string[] | null; meta_description?: string | null;
  meta_keywords?: string | null; cover_image_alt?: string | null; extra_image_alts?: string[] | null;
  seo_title?: string | null; is_unpublished?: boolean; updated_at?: string; content_modified_at?: string | null;
};

interface Props {
  posts: BlogPost[];
  loading: boolean;
  error: boolean;
  editingPostId: number | null;
  showToast: (msg: string, ok?: boolean) => void;
  refresh: () => void;
  onEdit: (post: BlogPost) => void;
  onAction: (action: PostAction, post: BlogPost) => void;
}

export type PostAction = "visibility" | "seo" | "duplicate" | "delete";
const initial = { search: "", school: "", location: "", category: "", status: "", order: "Newest first" };
type Criteria = typeof initial;
const status = (post: BlogPost) => post.is_unpublished ? "Unpublished" :
  new Date(post.published_at).getTime() > Date.now() ? "Future dated" : "Published";
const updated = (post: BlogPost) => post.content_modified_at || post.updated_at;
const dateText = (date: string) => new Date(date).toLocaleDateString("en-US", { timeZone: PT, month: "short", day: "numeric", year: "numeric" });

function indexPost(p: BlogPost) {
  const labels = resolvePostCategories(p, null).map(c => c.label);
  const text = [p.title, p.slug, p.meta_keywords, p.body, ...labels].join(" ").toLowerCase();
  return { post: p, labels, text };
}

function matches({ post, labels, text }: ReturnType<typeof indexPost>, filters: Criteria) {
  if (filters.status && status(post) !== filters.status) return false;
  if (filters.category && !labels.includes(filters.category)) return false;
  return [filters.search, filters.location, filters.school].every(s => text.includes(s.trim().toLowerCase()));
}

function compare(a: BlogPost, b: BlogPost, order: string) {
  if (order === "Title") return a.title.localeCompare(b.title);
  if (order === "Last modified") return Date.parse(updated(b) || b.published_at) - Date.parse(updated(a) || a.published_at);
  return (Date.parse(b.published_at) - Date.parse(a.published_at)) * (order === "Oldest first" ? -1 : 1);
}

function Filters({ filters, set, categories }: { filters: Criteria; set: (v: Criteria) => void; categories: string[] }) {
  function options(key: keyof Criteria, label: string, values: readonly string[]) {
    return <select aria-label={label} className={field} style={inputStyle} value={filters[key]}
      onChange={e => set({ ...filters, [key]: e.target.value })}>
      {key !== "order" && <option value="">{label}</option>}
      {values.map(value => <option key={value}>{value}</option>)}
    </select>;
  }
  return <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 mb-4">
    <input type="search" className={field} style={inputStyle} aria-label="Search posts" placeholder="Search posts" value={filters.search}
      onChange={e => set({ ...filters, search: e.target.value })} />
    {options("status", "All statuses", ["Published", "Unpublished", "Future dated"])}
    {options("category", "All categories", categories)}
    {options("school", "All schools", GRAD_SCHOOL_OPTIONS)}
    {options("location", "All locations", GRAD_LOCATION_OPTIONS)}
    {options("order", "Sort posts", ["Newest first", "Oldest first", "Last modified", "Title"])}
  </div>;
}

function PostRow({ p, post, categories, toggle, expanded }: {
  p: Props; post: BlogPost; categories: string[]; toggle: () => void; expanded: boolean;
}) {
  const editing = post.id === p.editingPostId;
  const count = Number(!!post.cover_image_url) + (post.extra_image_urls?.length ?? 0);
  const modified = updated(post);
  return <li className="py-4 border-t space-y-3" style={{ borderColor: T.border }}>
    <div className="flex gap-3 items-center">
      {/* eslint-disable-next-line @next/next/no-img-element -- admin thumbnail */}
      {post.cover_image_url && <img loading="lazy" alt="" src={post.cover_image_url} className="w-16 h-20 rounded-md object-cover" />}
      <div className="min-w-0">
        <h3 className="text-base font-semibold wrap-anywhere">{post.title}</h3>
        <p className="text-sm mt-1" style={{ color: T.inkSoft }}>{status(post)} · {dateText(post.published_at)}
          {modified && " · Modified " + dateText(modified)} · {count} {count === 1 ? "photo" : "photos"}
          {categories.length > 0 && " · " + categories.join(", ")}</p>
      </div>
    </div>
    <div className="flex gap-1 flex-wrap items-center">
      {status(post) === "Published" && <a className={control + " inline-flex items-center"} style={{ color: T.link }} href={"/blog/" + post.slug}
        target="_blank" rel="noreferrer">View post</a>}
      <button className={control} style={{ background: T.insetStrong }} disabled={editing} onClick={() => p.onEdit(post)}>{editing ? "Editing" : "Edit"}</button>
      <button className={control} onClick={() => p.onAction("duplicate", post)}>Duplicate as draft</button>
      <button className={control} disabled={editing} aria-expanded={expanded && !editing} onClick={toggle}>Photos &amp; history</button>
      <button className={control} disabled={editing} onClick={() => p.onAction("seo", post)}>Fill missing SEO</button>
      <button className={control} disabled={editing} onClick={() => p.onAction("visibility", post)}>
        {post.is_unpublished ? "Republish" : "Unpublish"}</button>
      <button className={control} style={{ color: T.red }} disabled={editing} onClick={() => p.onAction("delete", post)}>Delete</button>
    </div>
    {expanded && !editing && <BlogPostImages postId={post.id} showToast={p.showToast} onChanged={p.refresh} live={status(post) === "Published"} />}
  </li>;
}

function BlogPostList(p: Props) {
  const [open, setOpen] = useState<number | null>(null);
  const [filters, setFilters] = useState(initial);
  const indexed = useMemo(() => p.posts.map(indexPost), [p.posts]);
  const categories = [...new Set(indexed.flatMap(item => item.labels))].sort();
  const visible = indexed.filter(item => matches(item, filters)).sort((a, b) => compare(a.post, b.post, filters.order));
  return <section id="blog-library" aria-label="Post library" className="scroll-mt-32">
    <div className="flex justify-between items-center gap-3 flex-wrap mb-2">
      <h2 className="text-xl" style={{ fontFamily: T.display }}>Articles ({visible.length} of {p.posts.length})</h2>
      <button className={control} onClick={() => setFilters(initial)}>Reset filters</button>
    </div>
    <Filters filters={filters} set={setFilters} categories={categories} />
    {p.error ? <p role="alert">Could not refresh posts. <button className={control} onClick={p.refresh}>Try again</button></p> :
      p.loading ? <p role="status">Loading posts…</p> : !visible.length ?
        <p>{p.posts.length ? "No posts match these filters." : "No posts yet."}</p> :
        <ul>{visible.map(({ post, labels }) => <PostRow key={post.id} post={post} p={p} categories={labels}
          expanded={open === post.id} toggle={() => setOpen(open === post.id ? null : post.id)} />)}</ul>}
  </section>;
}

export default memo(BlogPostList);
