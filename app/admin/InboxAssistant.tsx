"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { T } from "./adminTheme";
import { EditorActivity, ASSISTANT_API as API } from "./EditorActivity";
import type { AdminInquiry } from "@/lib/adminInquiries";
import type { InboxThread } from "@/app/api/gmail/inbox/route";

const modes = { off: "Off", preview: "Preview", live: "Live" };
const states: Record<string, string> = {
  pending: "Pending", working: "Checking", writing: "Saving draft", review: "Needs review", skipped: "Skipped",
  preview: "Preview", done: "Checked", drafted: "Draft ready", stale: "Outdated draft",
};
type Mode = keyof typeof modes;
type Action = { mode: Mode } | { id: string; retry: true } | { id: string; inquiryId: number };
type Item = {
  id: string; threadId: string; inquiryId: number | null; state: string; reason: string | null;
  draftUrl: string | null; threadUrl: string; canRetry: boolean; candidates: { id: number; name: string }[];
};
export type AssistantStatus = {
  mode: Mode; canPreview: boolean; canLive: boolean; health: string;
  lastSync: string | null; watchExpires: string | null; pending: number;
  spend: number | null; budget: number; warning: number; items: Item[];
};
type Assistant = ReturnType<typeof useInboxAssistant>;
const control = "min-h-11 rounded-lg px-3 font-semibold hover:underline focus-visible:outline-2 disabled:no-underline disabled:cursor-not-allowed";
const link = "inline-flex items-center min-h-11 font-semibold underline underline-offset-4 hover:decoration-2";
const pt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});

function useStatus(enabled: boolean, inquiryId?: number) {
  const url = inquiryId ? API + "?inquiryId=" + inquiryId : API;
  const [result, setResult] = useState<{ url: string; data: AssistantStatus } | null>(null);
  const [failed, setFailed] = useState(false);
  const seq = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++seq.current;
    try {
      const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15000) });
      const data: AssistantStatus = await response.json();
      if (!response.ok || !Object.hasOwn(modes, data.mode) || !Array.isArray(data.items)) throw new Error();
      if (request === seq.current) {
        setResult({ url, data });
        setFailed(false);
      }
    } catch {
      if (request === seq.current) setFailed(true);
    }
  }, [url]);
  useEffect(() => {
    if (!enabled) return;
    const sequence = seq;
    void refresh();
    window.addEventListener("focus", refresh);
    return () => { sequence.current++; window.removeEventListener("focus", refresh); };
  }, [enabled, refresh]);
  return { status: enabled && result?.url === url ? result.data : null, failed, refresh };
}

export function useInboxAssistant(enabled: boolean) {
  const { status, failed, refresh } = useStatus(enabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(action: Action) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(API, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action),
        signal: AbortSignal.timeout(30000),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) setError(result.error || "Could not update the inbox assistant.");
    } catch {
      setError("Update unconfirmed. Check the current status before trying again.");
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  return { status, busy, error, failed, refresh, submit };
}

export function GmailLink({ item }: { item: Item }) {
  const url = item.draftUrl || item.threadUrl;
  if (!url?.startsWith("https://mail.google.com/mail/")) return null;
  return <a className={link} style={{ color: T.action }} href={url} target="_blank" rel="noopener noreferrer">
    {item.draftUrl ? "Review draft in Gmail" : "Open thread in Gmail"}
  </a>;
}

function ModeControls({ assistant, status }: { assistant: Assistant; status: AssistantStatus }) {
  const [confirm, setConfirm] = useState(false);
  const { busy, failed, submit } = assistant;
  return <>
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Assistant mode">
      {(Object.keys(modes) as Mode[]).map(mode => {
        const current = status.mode === mode;
        const locked = mode === "live" ? !status.canLive : mode === "preview" && !status.canPreview;
        return <button key={mode} type="button" className={control} aria-pressed={current}
          style={current ? { color: T.actionText, background: T.action } : {
            color: locked ? T.inkFaint : T.ink, background: T.inset,
          }}
          disabled={busy || (!current && locked) || (failed && mode !== "off")}
          onClick={() => { setConfirm(!current && mode === "live"); if (!current && mode !== "live") void submit({ mode }); }}>
          {modes[mode]}
        </button>;
      })}
    </div>
    {confirm && status.canLive && !failed && <div className="space-y-1">
      <p>Live updates client records and may use your email AI budget to create Gmail drafts. Only you can send.</p>
      <button type="button" className={control} disabled={busy} style={{ color: T.actionText, background: T.action }}
        onClick={() => { setConfirm(false); void submit({ mode: "live" }); }}>Enable live</button>
      <button type="button" className={control} onClick={() => setConfirm(false)}>Cancel</button>
    </div>}
    <p>{status.mode === "live"
      ? "Review and edit drafts in Gmail. Only you can send."
      : "Preview shows decisions without changing client records, creating drafts or using paid AI."}</p>
    {!status.canLive && status.mode !== "live" && <p>Live requires setup and approval.</p>}
  </>;
}

function WorkItem({ item, assistant }: { item: Item; assistant: Assistant }) {
  const [selected, setSelected] = useState("");
  const { submit, busy, failed } = assistant;
  const candidate = item.candidates.find(choice => String(choice.id) === selected);
  const disabled = busy || failed;
  return <li aria-label={`Gmail thread ${item.threadId}`} className="flex flex-wrap items-center gap-x-3 py-2" style={{ borderTop: "1px solid " + T.rowBorder }}>
    <div className="min-w-0 grow">
      <strong style={{ color: T.ink }}>{states[item.state] ?? "Check status"}</strong>
      {item.inquiryId && <span> · Inquiry #{item.inquiryId}</span>}
      {!item.inquiryId && <span> · Thread {item.threadId.slice(-8)}</span>}
      {item.reason && <p>{item.reason}</p>}
    </div>
    <GmailLink item={item} />
    {item.canRetry && <button type="button" className={control} style={{ background: T.inset }}
      disabled={disabled} onClick={() => void submit({ id: item.id, retry: true })}>Retry</button>}
    {item.candidates.length > 0 && <p className="w-full">Check this Gmail thread before linking a session.</p>}
    {item.candidates.length > 0 && <div className="flex w-full flex-wrap gap-2">
      <select value={selected} aria-label="Choose a session" onChange={e => setSelected(e.target.value)}
        disabled={disabled} className="min-h-11 min-w-0 max-w-full rounded-lg px-2 text-base sm:text-sm"
        style={{ color: T.ink, background: T.panelSolid, border: "1px solid " + T.borderStrong }}>
        <option value="">Choose a session</option>
        {item.candidates.map(option => <option key={option.id} value={option.id}>{option.name} · #{option.id}</option>)}
      </select>
      <button type="button" className={control} disabled={disabled || !candidate} style={{ background: T.inset }}
        onClick={() => candidate && void submit({ id: item.id, inquiryId: candidate.id })}>Link session</button>
    </div>}
  </li>;
}

function Health({ status }: { status: AssistantStatus }) {
  const { spend, budget, warning, pending, lastSync, watchExpires } = status;
  return <div className="space-y-1 tabular-nums">
    <p>{status.health} · {pending} pending</p>
    <p>Last successful check {lastSync ? pt.format(new Date(lastSync)) + " PT" : "—"}
      {watchExpires && <> · Watch expires {pt.format(new Date(watchExpires))} PT</>}</p>
    <p>Estimated email AI this month {spend === null ? "unavailable" : "$" + spend.toFixed(2)} of ${budget.toFixed(2)}</p>
    {spend !== null && spend >= warning && <p role="status" style={{ color: T.amber }}>
      {spend >= budget ? "Email AI limit reached." : "Approaching the email AI limit."}
    </p>}
  </div>;
}

export function AssistantPanel({ assistant }: { assistant: Assistant }) {
  const [open, setOpen] = useState(false);
  const { status, failed, error, busy, refresh } = assistant;
  const reviews = status?.items.filter(item => item.state === "review").length;
  const drafts = status?.items.filter(item => item.draftUrl).length;
  return <section className="mb-3 min-w-0 break-words text-sm leading-relaxed" aria-label="Inbox assistant"
    style={{ color: T.inkSoft, borderBottom: "1px solid " + T.rowBorder }}>
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
      className="flex min-h-11 w-full flex-wrap items-center gap-x-3 text-left hover:underline">
      <strong style={{ color: T.ink }}>Inbox assistant</strong>
      <span className="order-3 w-full sm:order-none sm:w-auto" aria-live="polite">{failed ? "Status unavailable" : status ? modes[status.mode] : "Checking…"}
        {!!reviews && " · " + reviews + " to review"}{!!drafts && " · " + drafts + (drafts > 1 ? " drafts" : " draft")}
        {status && status.spend !== null && status.spend >= status.warning && " · Budget warning"}
      </span>
      <span className="ml-auto text-xs font-semibold" style={{ color: T.action }}>{open ? "Hide" : "Manage"}</span>
    </button>
    {open && <div className="space-y-3 py-2" aria-busy={busy}>
      {failed && <div role="alert">Could not check the assistant.
        <button type="button" className={link} disabled={busy} onClick={() => void assistant.submit({ mode: "off" })}>
          Pause assistant
        </button>
      </div>}
      {error && <p role="alert">{error}</p>}
      {status && <>
        <ModeControls key={status.mode} status={status} assistant={assistant} />
        <Health status={status} />
        {!!status.items.length && <ul>{status.items.map(item =>
          <WorkItem key={item.id} item={item} assistant={assistant} />)}</ul>}
      </>}
      <button type="button" className={link} disabled={busy} onClick={() => void refresh()}>
        {busy ? "Updating…" : "Refresh status"}
      </button>
    </div>}
  </section>;
}

export function ConversationDraft({ inquiryId, unsaved = "" }: { inquiryId: number; unsaved?: string }) {
  const { status, failed, refresh } = useStatus(true, inquiryId);
  const drafts = status?.items.filter(item => item.inquiryId === inquiryId && item.draftUrl);
  return <>
    <EditorActivity key={inquiryId} mode={status?.mode} inquiries={{ [inquiryId]: unsaved }} />
    {(!status || failed || !!drafts?.length) && <aside className="px-3 text-sm" style={{ color: T.inkSoft }}>
    {failed ? <button type="button" className={link} onClick={() => void refresh()}>Check Gmail drafts again</button>
      : !status && <span role="status">Checking for Gmail drafts…</span>}
    {!!drafts?.length && <p>Automatic replies stay in Gmail. Your CRM draft is separate.</p>}
    {drafts?.map(item => <GmailLink key={item.id} item={item} />)}
    </aside>}
  </>;
}

type ReplyProps = {
  assistant: Assistant; thread: InboxThread; inquiries: AdminInquiry[]; loading: boolean;
  create: () => Promise<AdminInquiry | null>; open: (id: number) => void;
};

type InquiryLink = Pick<AdminInquiry, "id" | "email" | "gmail_thread_ids">;

function linkedInquiry(inquiries: InquiryLink[], thread: InboxThread) {
  const matches = inquiries.filter(row => row.email.toLowerCase() === thread.fromEmail.toLowerCase()
    && row.gmail_thread_ids?.includes(thread.threadId));
  return matches.length === 1 ? matches[0] : null;
}

export function unreadByInquiry(inquiries: InquiryLink[], threads: InboxThread[]) {
  const unread = new Map<number, InboxThread>();
  for (const thread of threads) {
    if (!thread.isUnread) continue;
    const linked = linkedInquiry(inquiries, thread);
    if (linked && !unread.has(linked.id)) unread.set(linked.id, thread);
  }
  return unread;
}

export function InboxReplyAction({ assistant, thread, inquiries, loading, create, open }: ReplyProps) {
  const [creating, setCreating] = useState(false);
  const draft = assistant.status?.items.find(item => item.threadId === thread.threadId && item.draftUrl);
  if (draft) return <div className="flex flex-1 px-2 text-xs"><GmailLink item={draft} /></div>;
  const matches = inquiries.filter(inquiry => inquiry.email.toLowerCase() === thread.fromEmail.toLowerCase());
  const linked = linkedInquiry(matches, thread);
  const disabled = loading || creating || (!assistant.status && !assistant.failed);
  if (matches.length && !linked) return <select className="min-h-11 min-w-0 flex-1 text-sm" aria-label="Choose a session to open its conversation"
    value="" disabled={disabled} style={{ color: T.ink, background: T.panelSolid }}
    onChange={event => open(Number(event.target.value))}>
    <option value="" disabled>Choose session</option>
    {matches.map(match => <option key={match.id} value={match.id}>
      {match.session_type || match.name} · {match.session_date || match.created_at.slice(0, 10)} · #{match.id}
    </option>)}
  </select>;
  async function start() {
    if (linked) return open(linked.id);
    setCreating(true);
    try {
      const created = await create();
      if (created) open(created.id);
    } finally { setCreating(false); }
  }
  return <button type="button" className="min-h-11 flex-1 text-xs font-semibold hover:underline"
    style={{ color: T.inkSoft }} disabled={disabled}
    onClick={start}>{matches.length ? "Draft Reply" : "Create lead & reply"}</button>;
}
