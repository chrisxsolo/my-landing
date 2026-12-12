"use client";
import { PT, dateForDisplay } from "@/lib/pacific";
// The ways into /admin/follow-ups from the CRM: the sidebar row, the mobile
// strip pill, the Inquiries header button and the chip on an inquiry card.
// All four read one FollowUpSummary, so they can never disagree.
import Link from "next/link";
import { T } from "@/app/admin/adminTheme";
import { followUpLeadAnchor, type FollowUpLeadState, type FollowUpSummary } from "@/lib/inquiryFollowUp/summary";
import { FOLLOW_UP_STATUS, type FollowUpStatus } from "@/lib/inquiryFollowUp/types";

export const FOLLOW_UPS_PATH = "/admin/follow-ups";
const ICON = "⏳";
const LABEL = "Follow-ups";

type Tone = { color: string; bg: string; border: string };
const AMBER: Tone = { color: T.amber, bg: T.amberBg, border: T.amberBorder };
const GREEN: Tone = { color: T.green, bg: T.greenBg, border: T.greenBorder };
const BLUE: Tone = { color: T.blue, bg: T.blueBg, border: T.blueBorder };
const RED: Tone = { color: T.red, bg: T.redBg, border: T.redBorder };

const shortDate = (iso: string): string =>
  dateForDisplay(iso).toLocaleDateString("en-US", { timeZone: PT, month: "short", day: "numeric" });

const CHIPS: Partial<Record<FollowUpStatus, { tone: Tone; text: (lead: FollowUpLeadState) => string }>> = {
  [FOLLOW_UP_STATUS.DRAFTED]: { tone: GREEN, text: () => "✉ Follow-up draft ready" },
  [FOLLOW_UP_STATUS.NEEDS_REVIEW]: { tone: AMBER, text: () => "⚠ Follow-up needs review" },
  [FOLLOW_UP_STATUS.FAILED]: { tone: AMBER, text: () => "⚠ Follow-up draft failed" },
  [FOLLOW_UP_STATUS.STALE]: { tone: RED, text: () => "⚠ Stale follow-up draft" },
  [FOLLOW_UP_STATUS.WAITING]: { tone: BLUE, text: (lead) => `${ICON} Follow-up due ${shortDate(lead.dueAt)}` },
  [FOLLOW_UP_STATUS.SENT]: { tone: { color: T.inkSoft, bg: T.neutralBg, border: T.border }, text: () => "✓ Followed up" },
};

function CountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="ml-auto flex-shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-black leading-none tabular-nums"
          style={{ background: T.amberBg, color: T.amber }}>
      {count}
    </span>
  );
}

/** Sidebar row, styled like the tab buttons around it. */
export function FollowUpSidebarLink({ summary }: { summary: FollowUpSummary }) {
  return (
    <Link href={FOLLOW_UPS_PATH}
      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-[7px] text-left text-[13px] font-semibold transition-all hover:bg-black/5"
      style={{ color: T.inkSoft }}>
      <span className="w-5 flex-shrink-0 text-center text-base leading-none">{ICON}</span>
      <span className="truncate">{LABEL}</span>
      <CountBadge count={summary.actionable} />
    </Link>
  );
}

/** Pill for the mobile tab strip. */
export function FollowUpMobileLink({ summary }: { summary: FollowUpSummary }) {
  return (
    <Link href={FOLLOW_UPS_PATH}
      className="flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 text-[12px] font-semibold transition-all"
      style={{ color: T.inkSoft, background: T.inset }}>
      <span className="text-sm leading-none">{ICON}</span>
      <span>{LABEL}</span>
      <CountBadge count={summary.actionable} />
    </Link>
  );
}

function headerDetail(summary: FollowUpSummary): string {
  if (summary.actionable > 0) return `${summary.actionable} to handle`;
  if (!summary.enabled) return "off";
  return summary.waiting > 0 ? `${summary.waiting} waiting` : "on";
}

/** Button beside Sync All in the Inquiries header. Amber when work is waiting. */
export function FollowUpHeaderButton({ summary }: { summary: FollowUpSummary }) {
  const tone = summary.actionable > 0 ? AMBER : { color: T.inkSoft, bg: T.panelSolid, border: T.border };
  return (
    <Link href={FOLLOW_UPS_PATH}
      title="48-hour follow-up drafts: switch, preview and review queue"
      className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-all hover:-translate-y-px"
      style={{ background: tone.bg, color: tone.color, border: `1px solid ${tone.border}` }}>
      <span>{ICON} {LABEL}</span>
      <span className="font-medium opacity-80">· {headerDetail(summary)}</span>
    </Link>
  );
}

/** Chip on an inquiry card; opens that lead on the follow-ups page. */
export function FollowUpChip({ inquiryId, lead }: { inquiryId: number; lead: FollowUpLeadState | undefined }) {
  const chip = lead && CHIPS[lead.status];
  if (!lead || !chip) return null;
  return (
    <Link href={`${FOLLOW_UPS_PATH}#${followUpLeadAnchor(inquiryId)}`}
      onClick={(event) => event.stopPropagation()}
      className="mb-2 inline-flex rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider transition-opacity hover:opacity-80"
      style={{ background: chip.tone.bg, color: chip.tone.color, border: `1px solid ${chip.tone.border}` }}>
      {chip.text(lead)}
    </Link>
  );
}
