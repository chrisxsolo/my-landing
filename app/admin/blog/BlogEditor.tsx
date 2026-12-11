import { useEffect, useState } from "react";
import { BlogAssistant } from "../BlogIntelligence";
import { T } from "../adminTheme";
import ScheduleControl, { emptyScheduleDraft } from "../publishing/ScheduleControl";
import AiPhotoDropZone from "./AiPhotoDropZone";
import { ArticleFields, ArticlePreview, MetadataFields } from "./ArticleFields";
import type { BlogPost } from "./BlogPostList";
import EditorPhotos, { control, usePhotoCleanup } from "./EditorPhotos";
import { useEditorRecovery } from "./editorRecovery";
import { fieldsFor, photosFor, type DraftFormFields, type Source } from "./saveBlogDraft";
import { saveLivePost } from "./saveLivePost";
import { useBlogDraftActions } from "./useBlogDraftActions";

type Props = {
  source: Source; posts: BlogPost[]; busy: string;
  showToast: (text: string, ok?: boolean) => void;
  run: (name: string, action: () => Promise<void>) => void;
  draftsChanged: () => void; onDirty: (dirty: boolean) => void;
  open: (source: Source) => void; published: (slug: string) => void;
};

export default function BlogEditor(p: Props) {
  const { source, busy, onDirty, run, showToast, published, draftsChanged } = p;
  const post = source && !("revision" in source) ? source : null;
  const draft = source && "revision" in source ? source : null;
  const [form, setForm] = useState(() => fieldsFor(source));
  const [photos, setPhotos] = useState(() => photosFor(source));
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(0);
  const [imagesChanged, setImagesChanged] = useState(false);
  const [schedule, setSchedule] = useState(false);
  const [when, setWhen] = useState(() => emptyScheduleDraft());
  usePhotoCleanup(photos);
  const recovery = useEditorRecovery(source, form, imagesChanged, dirty, !!busy || !!pending);
  const { backup } = recovery;
  useEffect(() => onDirty(dirty || !!pending), [dirty, pending, onDirty]);
  function change(fields: Partial<DraftFormFields>) { setDirty(true); setForm(value => ({ ...value, ...fields })); }
  function open(next: Source) { recovery.clear(); p.open(next); }
  const close = () => open(null);
  const submit = useBlogDraftActions({ form, photos, editingDraft: draft, scheduleWhen: when, showToast,
    draftsChanged, close, reopen: open, published });

  function save() {
    if (draft) return run("Publishing…", () => submit("publish"));
    if (post && post.slug !== form.slug && !confirm("Change the URL of this post?")) return;
    run(post ? "Updating…" : "Publishing…", async () => {
      const result = await saveLivePost(form, photos, post);
      if (!post?.is_unpublished && (!post || new Date(form.published_at).getTime() <= Date.now())) published(result.slug);
      else published("");
      showToast(result.syncFailed ? "Saved, but the image library did not sync." : post ? "Post updated" : "Post published", !result.syncFailed);
      close();
    });
  }
  function saveDraft() { run("Saving…", () => submit("save")); }
  function cancel() {
    if (!dirty && !pending && !backup || confirm("Discard unsaved text and photo changes?")) close();
  }
  const status = busy || (recovery.failed ? "Recovery unavailable. Save before leaving." :
    dirty ? "Text saved in this tab only." : draft ? "Private draft" : post ? post.is_unpublished ? "Unpublished" : "Editing saved post" : "");
  return <section aria-label="Article editor" className="rounded-xl p-4 sm:p-6 space-y-3" style={{ background: T.panelSolid, color: T.ink }}>
    <header className="flex flex-wrap justify-between items-center gap-2">
      <h2 tabIndex={-1} id="blog-editor-heading" className="text-2xl scroll-mt-32" style={{ fontFamily: T.display }}>
        {post ? "Edit article" : draft ? "Edit private draft" : "New blog post"}
      </h2>
      {(source || dirty || pending > 0) && <button className={control} disabled={!!busy} onClick={cancel}>{source ? "Cancel edit" : "Clear editor"}</button>}
    </header>
    <p role="status" className="text-sm" style={{ color: T.inkSoft }}>{status}
      {(imagesChanged || !!pending) && " Photo changes won’t survive a reload."}</p>
    {backup && <div role="status" className="text-sm">
      <p>Recover unsaved text for “{backup.form.title || "Untitled"}”? {recovery.stale && "The saved version has changed since this backup."}
        {backup.imagesChanged && " Reapply any photo edits."}</p>
      <button className={control} disabled={!!busy} style={{ color: T.link }} onClick={() => { change(backup.form); recovery.clear(); }}>Restore text</button>
      <button className={control} disabled={!!busy} onClick={recovery.clear}>Discard backup</button>
    </div>}
    <fieldset className="min-w-0 space-y-5" disabled={!!busy || !!backup}
      onKeyDown={e => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
          e.preventDefault();
          if (!busy && !backup && !e.repeat && !post) saveDraft();
          else if (post) showToast("Use Update post to confirm changes to an existing article.");
        }
      }}>
      <AiPhotoDropZone run={run} busy={!!busy || !!backup} showToast={showToast} onDraft={item => { open(item); draftsChanged(); }} onPublished={published}
        dirty={dirty} onFiles={setPending} />
      <ArticleFields form={form} source={source} change={change} />
      <EditorPhotos photos={photos} busy={!!busy || !!backup} showToast={showToast}
        onChange={next => { setPhotos(next); setDirty(true); setImagesChanged(true); }} />
      {!post && !photos.cover && !!photos.gallery.length && <p className="text-sm" style={{ color: T.amber }}>The first gallery photo becomes the cover when saved as a private draft.</p>}
      <MetadataFields form={form} source={source} change={change} />
      <BlogAssistant form={form} posts={p.posts} cover={photos.cover?.preview ?? null} alt={photos.cover?.alt ?? ""}
        postId={post?.id ?? null} gallery={photos.gallery.map(photo => photo.alt)} onBody={body => change({ body })} />
      <ArticlePreview form={form} photos={photos} />
      {schedule && <ScheduleControl value={when} onChange={setWhen} theme="dark" />}
      <div className="flex flex-wrap gap-2">
        {!post && <>
          <button className={control} style={{ background: T.insetStrong }} onClick={saveDraft} aria-keyshortcuts="Control+s Meta+s">Save draft</button>
          <button className={control} aria-expanded={schedule} onClick={() => schedule ? run("Scheduling…", () => submit("schedule")) : setSchedule(true)}>
            {schedule ? "Confirm schedule" : "Schedule…"}</button>
          {schedule && <button className={control} onClick={() => setSchedule(false)}>Cancel scheduling</button>}
        </>}
        <button className={control + " grow"} style={{ background: T.action, color: T.actionText }} onClick={save}>
          {busy || (post ? "Update post" : "Publish now")}</button>
      </div>
    </fieldset>
  </section>;
}
