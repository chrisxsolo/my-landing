"use client";
import { PT } from "@/lib/pacific";
// The review queue: one card per follow-up, grouped by what Chris needs to do.
import { T } from "@/app/admin/adminTheme";
import { followUpLeadAnchor } from "@/lib/inquiryFollowUp/summary";
import { REASON_LABELS, FOLLOW_UP_STATUS, type FollowUpReason } from "@/lib/inquiryFollowUp/types";
import type { QueueRow } from "./followUpsApi";

type Tone = "green" | "red" | "amber" | "blue" | "neutral";

const GROUPS: { title: string; hint: string; statuses: string[]; tone: Tone }[] = [
  { title: "Stale drafts — do not send", hint: "Something changed after the draft was written. Delete it in Gmail.", statuses: [FOLLOW_UP_STATUS.STALE], tone: "red" },
  { title: "Drafts ready in Gmail", hint: "Read it, edit it, send it yourself. Nothing is sent for you.", statuses: [FOLLOW_UP_STATUS.DRAFTED], tone: "green" },
  { title: "Needs your review", hint: "No draft was written. Decide whether to follow up.", statuses: [FOLLOW_UP_STATUS.NEEDS_REVIEW, FOLLOW_UP_STATUS.FAILED], tone: "amber" },
  { title: "Waiting on the 48 hours", hint: "Your reply is verified in Gmail Sent and unanswered. The clock is running.", statuses: [FOLLOW_UP_STATUS.WAITING], tone: "blue" },
  { title: "Finished", hint: "Skipped, sent, discarded or dismissed.", statuses: [FOLLOW_UP_STATUS.SKIPPED, FOLLOW_UP_STATUS.SENT, FOLLOW_UP_STATUS.DISCARDED, FOLLOW_UP_STATUS.DISMISSED], tone: "neutral" },
];

const TONES: Record<Tone, { color: string; bg: string; border: string }> = {
  green: { color: T.green, bg: T.greenBg, border: T.greenBorder },
  red: { color: T.red, bg: T.redBg, border: T.redBorder },
  amber: { color: T.amber, bg: T.amberBg, border: T.amberBorder },
  blue: { color: T.blue, bg: T.blueBg, border: T.blueBorder },
  neutral: { color: T.inkSoft, bg: T.neutralBg, border: T.border },
};

export function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", { timeZone: PT, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function reasonLabel(reason: string | null): string {
  if (!reason) return "";
  return REASON_LABELS[reason as FollowUpReason] ?? reason;
}

const buttonStyle = { border: `1px solid ${T.borderStrong}`, color: T.ink, background: T.inset } as const;

function RowActions({ row, busy, onAction }: { row: QueueRow; busy: boolean; onAction: Props["onAction"] }) {
  const undrafted = row.status === FOLLOW_UP_STATUS.WAITING || row.status === FOLLOW_UP_STATUS.NEEDS_REVIEW || row.status === FOLLOW_UP_STATUS.FAILED;
  if (!undrafted) return null;
  const cls = "rounded-full px-3 py-1 text-xs disabled:opacity-50";
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {row.status !== FOLLOW_UP_STATUS.WAITING && (
        <button className={cls} style={buttonStyle} disabled={busy} onClick={() => onAction(row, "approve")}>
          {row.status === FOLLOW_UP_STATUS.FAILED ? "Try again" : "Draft it anyway"}
        </button>
      )}
      {row.status === FOLLOW_UP_STATUS.WAITING && (
        <button className={cls} style={buttonStyle} disabled={busy} onClick={() => onAction(row, "snooze")}>Snooze 3 days</button>
      )}
      <button className={cls} style={buttonStyle} disabled={busy} onClick={() => onAction(row, "dismiss")}>Don&apos;t follow up</button>
    </div>
  );
}

function RowCard({ row, tone, busy, onAction }: { row: QueueRow; tone: Tone; busy: boolean; onAction: Props["onAction"] }) {
  const colors = TONES[tone];
  const hasDraft = !!row.gmail_draft_id;
  return (
    <li id={followUpLeadAnchor(row.inquiry_id)} className="scroll-mt-6 rounded-xl p-4" style={{ background: T.panel, border: `1px solid ${colors.border}` }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <a href={`/admin/conversation/${row.inquiry_id}`} className="font-medium underline-offset-2 hover:underline" style={{ color: T.ink }}>
          {row.inquiry?.name ?? `Inquiry ${row.inquiry_id}`}
        </a>
        <span className="rounded-full px-2 py-0.5 text-xs" style={{ color: colors.color, background: colors.bg }}>
          {row.status.replace("_", " ")}
        </span>
      </div>
      <p className="mt-1 text-xs" style={{ color: T.inkSoft, fontFamily: T.mono }}>
        {row.recipient} · your reply {formatWhen(row.first_reply_at)} · due {formatWhen(row.snoozed_until ?? row.due_at)}
      </p>
      {row.reason && <p className="mt-2 text-sm" style={{ color: colors.color }}>{reasonLabel(row.reason)}</p>}
      {row.detail && <p className="mt-1 text-sm" style={{ color: T.inkSoft }}>{row.detail}</p>}
      {row.draft_body && (
        <pre className="mt-3 whitespace-pre-wrap rounded-lg p-3 text-sm" style={{ background: T.inset, color: T.ink, fontFamily: "inherit" }}>
          {row.draft_body}
        </pre>
      )}
      {row.gmail_url && (
        <a href={row.gmail_url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm underline" style={{ color: T.action }}>
          {hasDraft ? "Open the draft in Gmail" : "Open the thread in Gmail"}
        </a>
      )}
      <RowActions row={row} busy={busy} onAction={onAction} />
    </li>
  );
}

type Props = {
  rows: QueueRow[];
  busyId: string | null;
  onAction: (row: QueueRow, action: "approve" | "snooze" | "dismiss") => void;
};

export default function FollowUpQueue({ rows, busyId, onAction }: Props) {
  if (!rows.length) {
    return <p className="text-sm" style={{ color: T.inkSoft }}>Nothing is being tracked yet. A lead appears here once your first reply is found in Gmail Sent.</p>;
  }
  return (
    <div className="space-y-8">
      {GROUPS.map((group) => {
        const members = rows.filter((row) => group.statuses.includes(row.status));
        if (!members.length) return null;
        return (
          <section key={group.title}>
            <h2 className="text-lg" style={{ color: T.ink, fontFamily: T.display }}>{group.title} ({members.length})</h2>
            <p className="mb-3 text-sm" style={{ color: T.inkSoft }}>{group.hint}</p>
            <ul className="space-y-3">
              {members.map((row) => (
                <RowCard key={row.id} row={row} tone={group.tone} busy={busyId === row.id} onAction={onAction} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
