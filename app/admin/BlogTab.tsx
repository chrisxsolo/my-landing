"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { T } from "./adminTheme";
import { publishingApi } from "./publishing/publishingApi";
import BlogDraftsPanel, { prepareDraftForEditing } from "./blog/BlogDraftsPanel";
import BlogPostList, { type BlogPost, type PostAction } from "./blog/BlogPostList";
import BlogEditor from "./blog/BlogEditor";
import { blogPostsApi } from "./blogPostsApi";
import { BlogHealth } from "./BlogIntelligence";
import { duplicatePost, type Source } from "./blog/saveBlogDraft";

type Props = { showToast: (msg: string, ok?: boolean) => void };

function useArticles(showToast: Props["showToast"]) {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const latest = useRef(0);
  const toast = useRef(showToast);
  useEffect(() => { toast.current = showToast; }, [showToast]);
  const refresh = useCallback(async () => {
    const current = ++latest.current;
    setLoading(true);
    try {
      const result = await blogPostsApi.list();
      if (!Array.isArray(result.posts)) throw new Error("Invalid post list");
      if (current === latest.current) { setPosts(result.posts); setError(false); }
      return result.posts;
    } catch (err) {
      if (current === latest.current) {
        setError(true);
        toast.current(err instanceof Error ? err.message : "Could not load posts", false);
      }
    } finally { if (current === latest.current) setLoading(false); }
  }, []);
  return { posts, loading, error, refresh };
}

export default function BlogTab({ showToast }: Props) {
  const articles = useArticles(showToast);
  const [source, setSource] = useState<Source>(null);
  const [editorKey, setEditorKey] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [draftsRefresh, setDraftsRefresh] = useState(0);
  const [busy, setBusy] = useState("");
  const [publishedSlug, setPublishedSlug] = useState<string | null>(null);
  const lock = useRef(false);
  const mounted = useRef(false);
  const draftsChanged = () => setDraftsRefresh(n => n + 1);
  const draftId = source && "revision" in source ? source.id : null;
  const postId = source && !("revision" in source) ? source.id : null;

  function open(next: Source) {
    setDirty(false);
    setSource(next);
    setEditorKey(n => n + 1);
    const url = new URL(window.location.href);
    url.searchParams.delete("post");
    url.searchParams.delete("draft");
    if (next) url.searchParams.set("revision" in next ? "draft" : "post", String(next.id));
    window.history.replaceState(null, "", url);
    requestAnimationFrame(() => document.getElementById("blog-editor-heading")?.focus());
  }

  const maySwitch = () => !lock.current && (!dirty || confirm("Switch articles? Only the current text can be recovered in this tab. Unsaved photos will be lost."));
  const editPost = (post: BlogPost) => { if (maySwitch()) open(post); };
  function published(slug: string) {
    setPublishedSlug(slug || null);
    void articles.refresh();
  }

  async function run(name: string, action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(name);
    setPublishedSlug(null);
    try { await action(); }
    catch (err) {
      draftsChanged();
      showToast(err instanceof Error ? err.message : "Could not complete this action", false);
    }
    finally {
      lock.current = false;
      setBusy("");
    }
  }

  useEffect(() => {
    if (mounted.current) return;
    mounted.current = true;
    const params = new URLSearchParams(window.location.search);
    const draft = params.get("draft");
    const post = params.get("post");
    const list = articles.refresh();
    if (!draft && !post) return;
    void run("Opening…", async () => {
      if (draft) {
        const result = await publishingApi.getDraft(draft);
        const ready = await prepareDraftForEditing(result.draft, showToast);
        if (ready) { open(ready); if (result.draft.schedule) draftsChanged(); }
      } else {
        const match = (await list)?.find(p => p.id === Number(post));
        if (!match) throw new Error("This article could not be loaded.");
        open(match);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- consume deep links once per tab mount
  }, []);

  function act(action: PostAction, post: BlogPost) {
    const visibility = post.is_unpublished ? "Republish" : "Unpublish";
    if (action === "visibility" && !confirm(visibility + ' "' + post.title + '"?')) return;
    if (action === "delete" && !confirm('Permanently delete "' + post.title + '"? Use Unpublish to hide it instead.')) return;
    if (action === "duplicate" && !maySwitch()) return;
    void run("Working…", async () => {
      if (action === "duplicate") {
        const { draft } = await duplicatePost(post);
        open(draft);
        draftsChanged();
        showToast("Private copy created. Review the title and URL before publishing.");
        return;
      }
      if (action === "seo") {
        const result = await blogPostsApi.generateSeo(post.id);
        showToast(result.unchanged ? "SEO fields already filled" : "Missing SEO fields processed");
      } else if (action === "visibility") {
        await blogPostsApi.update(post.id, { is_unpublished: !post.is_unpublished });
        showToast(visibility + "ed");
        if (post.is_unpublished) setPublishedSlug(post.slug);
      } else {
        await blogPostsApi.deletePost(post.id);
        showToast("Post deleted");
      }
      await articles.refresh();
    });
  }

  return <div className="space-y-7 min-w-0" style={{ color: T.ink }}>
    <nav aria-label="Article shortcuts" className="flex flex-wrap gap-x-5 text-sm font-semibold" style={{ color: T.link }}>
      <a className="min-h-11 content-center" href="#blog-drafts">Drafts &amp; scheduled</a>
      <a className="min-h-11 content-center" href="#blog-library">Article library</a>
    </nav>
    <BlogEditor key={editorKey} source={source} posts={articles.posts} showToast={showToast}
      onDirty={setDirty} busy={busy} run={run} open={open} published={published} draftsChanged={draftsChanged} />
    <fieldset disabled={!!busy} className="space-y-7 min-w-0">
      <BlogHealth posts={articles.posts} publishedSlug={publishedSlug} onEdit={editPost} />
      <BlogDraftsPanel showToast={showToast} onEdit={open} maySwitch={maySwitch} editingDraftId={draftId} refreshKey={draftsRefresh}
        onPublished={(_, slug) => published(slug)} />
      <BlogPostList {...articles} editingPostId={postId} showToast={showToast} onEdit={editPost} onAction={act} />
    </fieldset>
  </div>;
}
