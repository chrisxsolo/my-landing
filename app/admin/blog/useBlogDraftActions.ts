"use client";
import { useRef } from "react";
import type { BlogPostDraftDto } from "@/lib/contentPublishing/types";
import { publishingApi } from "../publishing/publishingApi";
import { describeScheduleDraft, toScheduleWhen, type ScheduleDraft } from "../publishing/ScheduleControl";
import { saveBlogDraft, type DraftFormFields, type Photos } from "./saveBlogDraft";

interface DraftActionDeps {
  form: DraftFormFields;
  photos: Photos;
  editingDraft: BlogPostDraftDto | null;
  scheduleWhen: ScheduleDraft;
  showToast: (msg: string, ok?: boolean) => void;
  draftsChanged: () => void;
  close: () => void;
  reopen: (draft: BlogPostDraftDto) => void;
  published: (slug: string) => void;
}

// The editor holds one lock through save + schedule/publish. A first save may
// allocate an id before a failed upload. Keep it for an in-place retry.
export function useBlogDraftActions(d: DraftActionDeps) {
  const allocated = useRef<BlogPostDraftDto | null>(null);

  return async function submitDraft(intent: "save" | "schedule" | "publish") {
    const summary = describeScheduleDraft(d.scheduleWhen);
    if (intent === "schedule" && !summary.ok) throw new Error(summary.text);
    const saved = await saveBlogDraft(d.form, d.photos, d.editingDraft ?? allocated.current, draft => {
      allocated.current = draft;
    });
    const { draft } = saved;
    d.draftsChanged();
    if (intent === "save") {
      d.showToast(saved.scheduleCancelled ? "Draft saved. Schedule cancelled after edits." :
        draft.incomplete ? "Draft saved. " + draft.incomplete : "Draft saved privately");
      d.close();
      return;
    }
    try {
      if (draft.incomplete) throw new Error(draft.incomplete);
      if (draft.schedule) throw new Error("This draft already has a schedule. Check the queue.");
      if (intent === "schedule") {
        await publishingApi.schedule({ kind: "blog_draft", id: draft.id }, toScheduleWhen(d.scheduleWhen), draft.revision);
        d.showToast(summary.text);
      } else {
        if (!confirm('Publish "' + draft.title + '" to the live site now?')) { d.reopen(draft); return; }
        const result = await publishingApi.publishDraftNow(draft.id, draft.revision);
        d.published(result.slug);
        const pending = !!result.revalidationFailures?.length;
        d.showToast(pending ? "Published. Page refresh needs attention." : "Post published", !pending);
      }
      d.draftsChanged();
      d.close();
    } catch (err) {
      d.reopen(draft);
      throw err;
    }
  };
}
