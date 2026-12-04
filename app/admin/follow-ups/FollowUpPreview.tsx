"use client";
// The dry run: what the worker WOULD do for each lead. Nothing is written.
import { T } from "@/app/admin/adminTheme";
import type { PreviewItem, RunSummary } from "@/lib/inquiryFollowUp/run";
import { formatWhen, reasonLabel } from "./FollowUpQueue";

const OUTCOME_LABELS: Record<PreviewItem["outcome"], string> = {
  would_draft: "Would draft now",
  waiting: "Waiting",
  skipped: "Skip",
  needs_review: "Hold for review",
};

type Props = {
  summary: RunSummary;
  busyInquiryId: number | null;
  onDraftLead: (item: PreviewItem) => void;
};

export default function FollowUpPreview({ summary, busyInquiryId, onDraftLead }: Props) {
  const items = [...summary.items].sort((a, b) => a.firstReplyAt.localeCompare(b.firstReplyAt));
  return (
    <section className="rounded-xl p-4" style={{ background: T.panel, border: `1px solid ${T.border}` }}>
      <h2 className="text-lg" style={{ color: T.ink, fontFamily: T.display }}>Preview</h2>
      <p className="mb-3 text-sm" style={{ color: T.inkSoft }}>
        Checked {summary.checked} open inquiries against Gmail. Nothing was written and no draft was created.
        Leads marked &ldquo;older lead&rdquo; were replied to before the switch was turned on and are never drafted automatically.
      </p>
      {summary.errors.map((error) => <p key={error} className="text-sm" style={{ color: T.red }}>{error}</p>)}
      {!items.length && <p className="text-sm" style={{ color: T.inkSoft }}>No open inquiry has a verified first reply.</p>}
      <ul className="divide-y" style={{ borderColor: T.rowBorder }}>
        {items.map((item) => (
          <li key={item.inquiryId} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div>
              <a href={`/admin/conversation/${item.inquiryId}`} className="text-sm underline-offset-2 hover:underline" style={{ color: T.ink }}>{item.name}</a>
              <p className="text-xs" style={{ color: T.inkSoft, fontFamily: T.mono }}>
                {item.email} · first reply {formatWhen(item.firstReplyAt)} · 48h at {formatWhen(item.dueAt)}
              </p>
              {(item.reason || item.detail) && (
                <p className="text-xs" style={{ color: T.inkSoft }}>{[reasonLabel(item.reason), item.detail].filter(Boolean).join(" — ")}</p>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs">
              {item.backfill && <span className="rounded-full px-2 py-0.5" style={{ background: T.neutralBg, color: T.inkSoft }}>older lead</span>}
              <span className="rounded-full px-2 py-0.5" style={{ background: item.outcome === "would_draft" ? T.greenBg : T.neutralBg, color: item.outcome === "would_draft" ? T.green : T.inkSoft }}>
                {OUTCOME_LABELS[item.outcome]}
              </span>
              {item.backfill && item.outcome === "would_draft" && (
                <button
                  className="rounded-full px-3 py-1 disabled:opacity-50"
                  style={{ border: `1px solid ${T.borderStrong}`, color: T.ink, background: T.inset }}
                  disabled={busyInquiryId === item.inquiryId}
                  onClick={() => onDraftLead(item)}
                >
                  Draft this one
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
