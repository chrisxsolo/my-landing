"use client";
// Section 4 — Item review (spec §7.4): one card per item with status chip,
// type-specific editor, Approve / Reject / Un-reject, autosave state line, and
// the 409 comparison prompt. Published items render display-only.
import { useEffect, useState } from "react";
import { T } from "@/app/admin/adminTheme";
import { engineApi } from "@/app/admin/content-engine/engineApi";
import { CONTENT_TYPE_LABELS, type EngineItem, type EnginePhoto, type PublicationScheduleDto } from "@/app/admin/content-engine/engineTypes";
import { CONTENT_STATUS } from "@/lib/contentStatus";
import { publishingApi } from "@/app/admin/publishing/publishingApi";
import ItemScheduleControls from "./ItemScheduleControls";
import { useAutosave } from "./useAutosave";
import { JournalEditor } from "./editorsJournal";
import { LocationGuideEditor } from "./editorsLocationGuide";
import {
  PortfolioEditor, SchoolEditor, GuideEditor, TestimonialEditor, LinksEditor,
  type EditorProps,
} from "./editorsSimple";
import { btn, card, chip, sectionTitle } from "./ui";

const EDITORS: Record<string, (props: EditorProps) => React.ReactElement> = {
  journal_post: JournalEditor,
  portfolio_pick: PortfolioEditor,
  school_page_photo: SchoolEditor,
  guide_photo: GuideEditor,
  testimonial_feature: TestimonialEditor,
  internal_link_suggestion: LinksEditor,
  location_guide: LocationGuideEditor,
};

// Shared content vocabulary for the states it covers; the two in-flight-only
// item states keep their own words.
const ITEM_STATUS: Record<EngineItem["status"], { label: string; color: string }> = {
  draft: CONTENT_STATUS.draft, approved: CONTENT_STATUS.approved, published: CONTENT_STATUS.published,
  failed: CONTENT_STATUS.failed,
  rejected: { label: "Rejected", color: T.inkFaint },
  publishing: { label: "Publishing…", color: T.blue },
};

type SaveSignal = (id: string, blocked: boolean) => void;

function ItemCard({ onPending, item, photos, schedule, marketingPermission, onChanged, serviceType }: {
  onPending?: SaveSignal; item: EngineItem; photos: EnginePhoto[]; schedule: PublicationScheduleDto | null;
  marketingPermission: boolean; onChanged: () => void; serviceType?: string;
}) {
  const { state, payload, edit, saveNow, resolveConflict } = useAutosave(
    item.id, item.payload, item.payload_revision, onChanged,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [busy,setBusy]=useState(false);
  const pending = busy || state.dirty || state.status === "saving";
  useEffect(()=>{
    if (!pending) return;
    onPending?.(item.id,true);
    return ()=>onPending?.(item.id,false);
  },[pending,onPending,item.id]);
  const Editor = EDITORS[item.content_type];
  // A scheduled item is bound to the revision that was reviewed: editing it
  // is an explicit act that cancels the schedule first (never a silent one).
  const scheduled = schedule !== null && schedule.state !== "cancelled" && schedule.state !== "published";
  const locked = item.status === "published" || item.status === "publishing" || item.status === "rejected" || scheduled;

  const unscheduleToEdit = async () => {
    if (!schedule || !confirm("Editing cancels this item's schedule. It stays approved; schedule it again when you are done. Continue?")) return;
    try {
      await publishingApi.cancel(schedule.id, schedule.schedule_version);
      onChanged();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "could not cancel the schedule");
    }
  };

  const act = async (action: "approve" | "reject" | "unreject") => {
    setNotice(null);
    try {
      if(pending) return;
      setBusy(true);
      const reason = action === "reject" ? (prompt("Rejection reason (optional)")) : undefined;
      if(reason===null) return;
      await engineApi.itemStatus(item.id, action, reason);
      onChanged();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "action failed");
    } finally { setBusy(false); }
  };

  const saveLine =
    state.status === "saving" ? "Saving…"
    : state.status === "editing" ? "Editing…"
    : state.status === "saved" ? `Saved ${state.savedAt}`
    : state.status === "save_failed" ? `Save failed — local backup preserved (${state.error})`
    : "";

  return (
    <div style={{ border: `1px solid ${T.border}`, borderRadius: 10, padding: 12, marginBottom: 10 }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
        <strong style={{ fontSize: 14 }}>{CONTENT_TYPE_LABELS[item.content_type] ?? item.content_type}</strong>
        <span style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          <span style={{ fontSize: 11, color: T.inkSoft }}>{saveLine}</span>
          <span style={chip(ITEM_STATUS[item.status].color, T.inset)} title={item.error ?? item.rejection_reason ?? undefined}>
            {ITEM_STATUS[item.status].label}
          </span>
          {(item.status === "draft" || item.status === "failed") && (
            <button style={btn(true)} disabled={pending} onClick={() => void act("approve")}>Approve</button>
          )}
          {(item.status === "draft" || item.status === "approved" || item.status === "failed") && (
            <button style={btn(false, true)} disabled={pending} onClick={() => void act("reject")}>Reject</button>
          )}
          {item.status === "rejected" && (
            <button style={btn(false)} disabled={pending} onClick={() => void act("unreject")}>Un-reject</button>
          )}
        </span>
      </div>
      {item.status === "failed" && item.error && (
        <p style={{ color: T.red, fontSize: 12 }}>{item.error}</p>
      )}
      {notice && <p style={{ color: T.red, fontSize: 12 }}>{notice}</p>}
      {state.status==="save_failed" && <button style={btn()} onClick={saveNow}>Retry save</button>}
      {!pending && <ItemScheduleControls item={item} schedule={schedule} marketingPermission={marketingPermission} onChanged={onChanged} />}
      {scheduled && (
        <p style={{ fontSize: 12, color: T.inkSoft, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          Locked while scheduled — the reviewed text is what will publish.
          <button style={{ ...btn(false), padding: "4px 10px" }} onClick={() => void unscheduleToEdit()}>Cancel schedule to edit</button>
        </p>
      )}

      {state.status === "conflict" && state.conflict && (
        <div style={{ border: `1px solid ${T.red}`, borderRadius: 8, padding: 10, marginBottom: 8, fontSize: 13 }}>
          <p style={{ marginTop: 0 }}>
            This item changed in another tab/device (server revision {state.conflict.payload_revision}).
          </p>
          <div style={{ display: "flex", gap: 8 }}>
            <button style={btn(false)} onClick={() => resolveConflict("server")}>Use server copy</button>
            <button style={btn(false, true)} onClick={() => resolveConflict("mine")}>Overwrite with mine</button>
          </div>
        </div>
      )}

      {Editor ? (
        <Editor payload={payload} photos={photos} onEdit={edit} disabled={locked || busy} serviceType={serviceType} />
      ) : (
        <pre style={{ fontSize: 12, overflowX: "auto" }}>{JSON.stringify(payload, null, 2)}</pre>
      )}
    </div>
  );
}

export default function ItemsSection({ onPending, items, photos, schedules, marketingPermission, onChanged, serviceType }: {
  onPending?: SaveSignal; items: EngineItem[]; photos: EnginePhoto[]; schedules: PublicationScheduleDto[];
  marketingPermission: boolean; onChanged: () => void; serviceType?: string;
}) {
  const scheduleOf = new Map(schedules.map((s) => [s.content_item_id, s]));
  return (
    <section style={card}>
      <h2 style={sectionTitle}>Review drafts ({items.length})</h2>
      {items.length === 0 ? (
        <p style={{ color: T.inkSoft, textAlign: "center", padding: 16 }}>
          No drafts yet — generate a content package above.
        </p>
      ) : (
        items.map((item) => (
          // key is item.id ONLY: a remount on every revision bump would drop editor
          // focus after each autosave and discard in-flight keystrokes. Own saves
          // adopt the new revision via the reducer; external edits surface as the
          // 409 conflict prompt by design.
          <ItemCard onPending={onPending} key={item.id} item={item} photos={photos} schedule={scheduleOf.get(item.id) ?? null}
            marketingPermission={marketingPermission} onChanged={onChanged} serviceType={serviceType} />
        ))
      )}
    </section>
  );
}
