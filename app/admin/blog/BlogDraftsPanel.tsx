"use client";
// Drafts & scheduled posts under the Blog form: every private draft with its
// completeness, its schedule (if any) and the actions — Edit, Schedule…,
// Publish now, Reschedule, Cancel, Delete — plus a link to the full queue.
import { useCallback, useEffect, useRef, useState } from "react";
import { BulkToolbar, SelectionCheckbox } from "../bulk/BulkToolbar";
import { useBulkSelection } from "../bulk/useBulkSelection";
import { field, inputStyle } from "./EditorPhotos";
import Link from "next/link";
import { C } from "@/lib/colors";
import { T } from "@/app/admin/adminTheme";
import type { BlogPostDraftDto, PublicationScheduleDto } from "@/lib/contentPublishing/types";
import { describeScheduledInstant } from "@/lib/contentPublishing/localTime";
import { publishingApi, PublishingApiError } from "@/app/admin/publishing/publishingApi";
import ScheduleControl, { describeScheduleDraft, emptyScheduleDraft, toScheduleWhen, type ScheduleDraft } from "@/app/admin/publishing/ScheduleControl";

interface Props {
  showToast: (msg: string, ok?: boolean) => void;
  onEdit: (draft: BlogPostDraftDto) => void;
  editingDraftId: string | null;
  /** Bumped by the parent after it saves a draft, so the list reloads. */
  refreshKey: number;
  /** A draft went live from this panel: the parent refreshes its live-post list (and closes its form if open). */
  onPublished: (draftId: string, slug: string) => void;
  maySwitch: () => boolean;
}

/**
 * Opening a scheduled draft for editing is an explicit act: the schedule is
 * cancelled FIRST (it was bound to the reviewed revision), then the form
 * opens. Shared by the panel's Edit button and the queue page's deep link.
 * Returns the draft to open, or null when the admin backed out or the cancel failed.
 */
export async function prepareDraftForEditing(
  d: BlogPostDraftDto, showToast: Props["showToast"],
): Promise<BlogPostDraftDto | null> {
  if (d.status !== "draft") { showToast("This draft has already been published", false); return null; }
  const s = d.schedule;
  if (s && (s.state === "queued" || s.state === "blocked" || s.state === "failed")) {
    if (!confirm("Editing cancels this draft's schedule. Schedule it again when you are done. Continue?")) return null;
    try {
      await publishingApi.cancel(s.id, s.schedule_version);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not cancel the schedule", false);
      return null;
    }
    showToast("Schedule cancelled — the draft is open for editing");
    return { ...d, schedule: null };
  }
  if (s?.state === "processing") { showToast("This draft is being published right now — wait for it to finish.", false); return null; }
  return d;
}

const STATE_LABEL: Record<PublicationScheduleDto["state"], string> = {
  queued: "Scheduled", processing: "Publishing…", published: "Published", blocked: "Needs attention", failed: "Publish failed", cancelled: "Cancelled",
};

const pill = "text-xs font-bold px-3 py-1.5 rounded-lg min-h-[44px]";

function describe(d: BlogPostDraftDto): string {
  const s = d.schedule;
  if (s) return `${STATE_LABEL[s.state]} · ${describeScheduledInstant(new Date(s.due_at), s.time_zone)}`;
  return d.incomplete ? `Draft · ${d.incomplete}` : "Draft · ready to schedule or publish";
}

function DraftRow({ draft, editing, onEdit, onChanged, onPublished, checkbox, showToast }: {
  draft: BlogPostDraftDto; editing: boolean; onEdit: () => void; onChanged: () => void;
  onPublished: () => void; checkbox: React.ReactNode; showToast: Props["showToast"];
}) {
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState<ScheduleDraft>(() => emptyScheduleDraft());
  const [busy, setBusy] = useState(false);
  const s = draft.schedule;
  const actionable = s && (s.state === "queued" || s.state === "blocked" || s.state === "failed");

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      setOpen(false);
      showToast(`${label} ✓`);
      if (label === "Published") onPublished();
    }
    catch (err) { showToast(err instanceof PublishingApiError && err.body.code === "already_published" ? "Already published." : err instanceof Error ? err.message : `${label} failed`, false); }
    finally { setBusy(false); onChanged(); }
  };
  const openPicker = () => {
    if (s) { const [date, time] = s.local_wall_time.split("T"); setWhen({ date, time, timeZone: s.time_zone }); }
    else setWhen(emptyScheduleDraft());
    setOpen(true);
  };
  const summary = open ? describeScheduleDraft(when) : { ok: false };

  return (
    <li className="bg-white rounded-2xl border border-slate-100 p-4" style={editing ? { outline: `2px solid ${C.p1}` } : {}}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0 flex gap-3 items-center">
          {checkbox}
          {/* eslint-disable-next-line @next/next/no-img-element -- private signed URL */}
          {draft.previewUrls[0] ? <img loading="lazy" src={draft.previewUrls[0]} alt="" className="w-14 h-14 rounded-xl object-cover flex-shrink-0" /> : <div className="w-14 h-14 rounded-xl flex-shrink-0" style={{ background: C.p1_06 }} />}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 wrap-anywhere">{draft.title || "Untitled draft"}</p>
            <p className="text-xs text-slate-500">{describe(draft)}{draft.images.length ? ` · ${draft.images.length} photo${draft.images.length === 1 ? "" : "s"}` : ""}</p>
            {s?.last_error && s.state !== "published" && s.state !== "cancelled" && <p role="alert" className="text-xs mt-1" style={{ color: T.amber }}>{s.last_error}</p>}
          </div>
        </div>
        <fieldset disabled={editing} className="flex gap-1.5 flex-wrap min-w-0">
          <button className={pill} style={{ background: C.p2_08, color: C.admin.pink }} onClick={onEdit} disabled={busy || s?.state === "processing"}>
            {editing ? "Editing" : s ? "Edit (cancels schedule)" : "Edit draft"}
          </button>
          {!s && (
            <>
              <button className={pill} style={{ background: C.p1_08, color: C.admin.violet, opacity: draft.incomplete ? 0.5 : 1 }} disabled={busy || !!draft.incomplete}
                title={draft.incomplete ?? "Pick a date and time"} onClick={openPicker}>Schedule…</button>
              <button className={pill} style={{ background: T.action, color: T.actionText, opacity: draft.incomplete ? 0.5 : 1 }} disabled={busy || !!draft.incomplete}
                title={draft.incomplete ?? "Publish this draft right now"}
                onClick={() => { if (confirm(`Publish "${draft.title}" now?`)) void run("Published", () => publishingApi.publishDraftNow(draft.id, draft.revision)); }}>Publish now</button>
              <button className={pill} style={{ color: T.red, background: T.redBg }} disabled={busy}
                onClick={() => { if (confirm(`Delete the draft "${draft.title || "Untitled"}"? This cannot be undone.`)) void run("Deleted", () => publishingApi.deleteDraft(draft.id)); }}>Delete</button>
            </>
          )}
          {actionable && (
            <>
              <button className={pill} style={{ background: C.p1_08, color: C.admin.violet }} disabled={busy} onClick={openPicker}>Reschedule</button>
              <button className={pill} style={{ background: T.action, color: T.actionText }} disabled={busy}
                onClick={() => { if (confirm(`Publish "${draft.title}" now instead of waiting?`)) void run("Published", () => publishingApi.publishNow(s.id, s.schedule_version)); }}>Publish now</button>
              {(s.state === "blocked" || s.state === "failed") && (
                <button className={pill} style={{ background: C.p1_08, color: C.admin.violet }} disabled={busy} onClick={() => void run("Queued again", () => publishingApi.retry(s.id, s.schedule_version))}>Retry</button>
              )}
              <button className={pill} style={{ color: T.red, background: T.redBg }} disabled={busy}
                onClick={() => { if (confirm("Cancel this schedule? The post stays a draft.")) void run("Schedule cancelled", () => publishingApi.cancel(s.id, s.schedule_version)); }}>Cancel schedule</button>
            </>
          )}
          {s?.state === "processing" && <span className="text-xs text-slate-500 self-center">Publishing right now…</span>}
        </fieldset>
      </div>
      {open && !editing && (
        <div className="mt-3 pt-3 border-t border-slate-100">
          <ScheduleControl value={when} onChange={setWhen} theme="dark" />
          <div className="flex gap-2 mt-3">
            <button className={pill} style={{ background: T.action, color: T.actionText, opacity: summary.ok ? 1 : 0.5 }} disabled={busy || !summary.ok}
              onClick={() => void run(s ? "Rescheduled" : "Scheduled", () => s
                ? publishingApi.reschedule(s.id, s.schedule_version, toScheduleWhen(when))
                : publishingApi.schedule({ kind: "blog_draft", id: draft.id }, toScheduleWhen(when), draft.revision))}>
              {s ? "Confirm new time" : "Confirm schedule"}
            </button>
            <button className={pill} style={{ background: T.inset, color: T.inkSoft }} disabled={busy} onClick={() => setOpen(false)}>Back</button>
          </div>
        </div>
      )}
    </li>
  );
}

export default function BlogDraftsPanel({ showToast, onEdit, editingDraftId, refreshKey, onPublished, maySwitch }: Props) {
  const [drafts, setDrafts] = useState<BlogPostDraftDto[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [state, setState] = useState("");
  const [opening, setOpening] = useState(false);
  const toastRef = useRef(showToast);
  const request = useRef(0);
  useEffect(() => { toastRef.current = showToast; }, [showToast]);
  const load = useCallback(async () => {
    const key = ++request.current;
    try {
      const { drafts: list } = await publishingApi.listDrafts();
      if (key !== request.current) return;
      setDrafts(list.filter(d => d.status === "draft"));
      setFailed(false);
    } catch (err) {
      if (key !== request.current) return;
      setFailed(true);
      toastRef.current(err instanceof Error ? err.message : "Could not load drafts", false);
    } finally {
      if (key === request.current) setLoaded(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load, refreshKey]);

  const editDraft = async (d: BlogPostDraftDto) => {
    if (!maySwitch()) return;
    if (!d.schedule) { onEdit(d); return; }
    setOpening(true);
    try {
      const ready = await prepareDraftForEditing(d, showToast);
      if (ready) { onEdit(ready); void load(); }
    } finally { setOpening(false); }
  };
  const visible = drafts.filter(d => [d.title, d.body, d.slug, d.meta_keywords].join(" ").toLowerCase().includes(search.trim().toLowerCase()))
    .filter(d => !state || (state === "draft" ? !d.schedule : d.schedule?.state === state));
  const selection = useBulkSelection(visible, JSON.stringify([search, state, editingDraftId]));
  return <fieldset id="blog-drafts" disabled={opening} className="min-w-0 scroll-mt-32">
    <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
      <h2 className="text-xl" style={{ fontFamily: T.display }}>Drafts &amp; scheduled ({visible.length})</h2>
      <Link href="/admin/content-engine/schedule" className="text-sm font-semibold" style={{ color: T.link }}>Open publishing queue</Link>
    </div>
    {failed ? <button className={pill} onClick={() => void load()}>Retry loading drafts</button> :
      !loaded ? <p role="status">Loading drafts…</p> : !drafts.length ?
        <p className="text-sm" style={{ color: T.inkSoft }}>No drafts. Save a draft above to keep it private.</p> :
        <>
          <div className="grid sm:grid-cols-2 gap-2">
            <input type="search" className={field} style={inputStyle} aria-label="Search drafts" placeholder="Search drafts"
              disabled={selection.busy} value={search} onChange={e => setSearch(e.target.value)} />
            <select className={field} style={inputStyle} aria-label="Draft status" value={state}
              disabled={selection.busy} onChange={e => setState(e.target.value)}>
              <option value="">All drafts</option>
              <option value="draft">Unscheduled</option>
              {(["queued", "processing", "failed", "blocked"] as const).map(s => <option key={s} value={s}>{STATE_LABEL[s]}</option>)}
            </select>
          </div>
          <BulkToolbar noun="drafts" visibleCount={visible.length} selection={selection} label={d => d.title || "Untitled"}
            onChanged={() => void load()} showToast={showToast}
            onCompleted={(_, rows, result) => {
              const first = rows.find(d => result.succeeded.includes(d.id));
              if (first) onPublished(first.id, first.slug);
            }}
            actions={[{ id: "publish", label: "Publish drafts", confirmation: "PUBLISH",
              description: "Publish the selected, complete drafts now. Scheduled drafts and the open article are skipped.",
              eligible: d => !d.schedule && !d.incomplete && d.id !== editingDraftId,
              perform: d => publishingApi.publishDraftNow(d.id, d.revision),
            }]} />
          {!visible.length && <p>No matching drafts.</p>}
          <fieldset disabled={selection.busy} className="min-w-0">
            <ul className="space-y-3 p-0 m-0">
              {visible.map(d => <DraftRow key={d.id} draft={d} editing={editingDraftId === d.id} showToast={showToast}
                onChanged={() => void load()} onPublished={() => onPublished(d.id, d.slug)} onEdit={() => void editDraft(d)}
                checkbox={<SelectionCheckbox label={"Select draft " + d.title} checked={selection.has(d.id)} onChange={() => selection.toggle(d.id)} />} />)}
            </ul>
          </fieldset>
        </>}
  </fieldset>;
}
