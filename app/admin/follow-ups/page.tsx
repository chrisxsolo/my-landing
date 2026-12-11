"use client";
// /admin/follow-ups — the 48-hour follow-up switch, preview and review queue.
// Everything on this page creates Gmail DRAFTS at most. Nothing is sent.
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { checkAuth, useAdminAuthed } from "@/lib/adminAuth";
import { T } from "@/app/admin/adminTheme";
import type { PreviewItem, RunSummary } from "@/lib/inquiryFollowUp/run";
import FollowUpQueue, { formatWhen } from "./FollowUpQueue";
import FollowUpPreview from "./FollowUpPreview";
import { fetchPreview, fetchQueue, patchFollowUps, runWorkerNow, type QueueResponse, type QueueRow } from "./followUpsApi";

export const dynamic = "force-dynamic";

const RECONNECT_URL = "/api/gmail/auth?reconnect=1";
const TOAST_MS = 4000;

type Busy = "switch" | "preview" | "run" | null;

function describeRun(summary: RunSummary): string {
  const parts = [`${summary.drafted} drafted`, `${summary.waiting} waiting`, `${summary.review} for review`, `${summary.skipped} skipped`, `${summary.stale} stale`];
  return `${parts.join(", ")}${summary.errors.length ? `. ${summary.errors[0]}` : ""}`;
}

export default function FollowUpsPage() {
  const router = useRouter();
  const authed = useAdminAuthed();
  const [queue, setQueue] = useState<QueueResponse | null>(null);
  const [preview, setPreview] = useState<RunSummary | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [busyInquiryId, setBusyInquiryId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  useEffect(() => { if (!checkAuth()) router.push("/admin"); }, [router]);

  const showToast = useCallback((msg: string, ok = true) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), TOAST_MS);
  }, []);

  const guard = useCallback(async (work: () => Promise<string | void>) => {
    try {
      const message = await work();
      if (message) showToast(message);
    } catch (error) {
      console.error("[follow-ups]", error);
      showToast(error instanceof Error ? error.message : "Something went wrong", false);
    }
  }, [showToast]);

  const reload = useCallback(async () => { setQueue(await fetchQueue()); }, []);
  useEffect(() => {
    if (!authed) return;
    let cancelled = false;
    fetchQueue()
      .then((loaded) => { if (!cancelled) setQueue(loaded); })
      .catch((error: unknown) => {
        console.error("[follow-ups] queue load failed:", error);
        showToast(error instanceof Error ? error.message : "Could not load the queue", false);
      });
    return () => { cancelled = true; };
  }, [authed, showToast]);

  // Arriving from an inquiry card (#lead-<id>): the queue loads after the
  // page, so the browser's own jump to the anchor finds nothing. Do it once.
  const queueLoaded = queue !== null;
  useEffect(() => {
    if (!queueLoaded || !window.location.hash) return;
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: "start" });
  }, [queueLoaded]);

  async function toggle() {
    if (!queue) return;
    const enable = !queue.settings.enabled;
    setBusy("switch");
    await guard(async () => {
      await patchFollowUps({ action: enable ? "enable" : "disable" });
      await reload();
      return enable ? "Follow-up drafts are ON. Only replies you send from now on are tracked." : "Follow-up drafts are OFF.";
    });
    setBusy(null);
  }

  async function loadPreview() {
    setBusy("preview");
    await guard(async () => { setPreview(await fetchPreview()); });
    setBusy(null);
  }

  async function runNow() {
    setBusy("run");
    await guard(async () => {
      const summary = await runWorkerNow();
      await reload();
      return describeRun(summary);
    });
    setBusy(null);
  }

  async function rowAction(row: QueueRow, action: "approve" | "snooze" | "dismiss") {
    setBusyRowId(row.id);
    await guard(async () => {
      await patchFollowUps({ action, id: row.id, ...(action === "snooze" ? { days: 3 } : {}) });
      await reload();
    });
    setBusyRowId(null);
  }

  async function draftLead(item: PreviewItem) {
    setBusyInquiryId(item.inquiryId);
    await guard(async () => {
      const result = await patchFollowUps({ action: "draft_lead", inquiryId: item.inquiryId });
      await reload();
      setPreview(null);
      return result.summary ? describeRun(result.summary) : undefined;
    });
    setBusyInquiryId(null);
  }

  if (!authed) return null;
  const settings = queue?.settings;
  const gmail = queue?.gmail;
  const pill = "rounded-full px-4 py-2 text-sm disabled:opacity-50";
  const lastRunErrors = (settings?.last_run_summary as RunSummary | null)?.errors ?? [];

  return (
    <main data-admin-theme="dark" className="min-h-screen px-4 py-8" style={{ background: T.page, backgroundImage: T.canvasGlow, color: T.ink }}>
      <div className="mx-auto max-w-3xl space-y-6">
        <header>
          <a href="/admin?tab=inquiries" className="text-sm" style={{ color: T.inkSoft }}>← Inquiries</a>
          <h1 className="mt-2 text-3xl" style={{ fontFamily: T.display }}>Follow-up drafts</h1>
          <p className="mt-1 text-sm" style={{ color: T.inkSoft }}>
            48 hours after your reply goes unanswered, one draft is written in that Gmail thread. That is your first reply, or your latest answer if the client wrote back and then went quiet. You send it. Nothing is ever sent for you.
          </p>
        </header>

        <section className="rounded-xl p-4" style={{ background: T.panel, border: `1px solid ${T.border}` }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-lg" style={{ fontFamily: T.display, color: settings?.enabled ? T.green : T.inkSoft }}>
                {settings ? (settings.enabled ? "On" : "Off") : "Loading…"}
              </p>
              <p className="text-xs" style={{ color: T.inkSoft, fontFamily: T.mono }}>
                {settings?.enabled ? `tracking replies sent after ${formatWhen(settings.enabled_at)}` : "no new drafts are written"}
                {settings?.last_run_at ? ` · last run ${formatWhen(settings.last_run_at)}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button className={pill} style={{ border: `1px solid ${T.borderStrong}`, background: T.inset, color: T.ink }} disabled={busy !== null} onClick={loadPreview}>
                {busy === "preview" ? "Checking Gmail…" : "Preview eligible leads"}
              </button>
              <button className={pill} style={{ border: `1px solid ${T.borderStrong}`, background: T.inset, color: T.ink }} disabled={busy !== null || !settings} onClick={runNow}>
                {busy === "run" ? "Running…" : "Run now"}
              </button>
              <button className={pill} style={{ background: T.action, color: T.actionText }} disabled={busy !== null || !settings} onClick={toggle}>
                {settings?.enabled ? "Turn off" : "Turn on"}
              </button>
            </div>
          </div>
          {lastRunErrors.map((error) => <p key={error} className="mt-3 text-sm" style={{ color: T.amber }}>Last run: {error}</p>)}
          {gmail && !gmail.connected && <p className="mt-3 text-sm" style={{ color: T.red }}>Gmail is not connected. Connect it from the Inquiries tab.</p>}
          {gmail?.connected && !gmail.canDraft && (
            <p className="mt-3 text-sm" style={{ color: T.amber }}>
              Gmail is connected without permission to create drafts. <a className="underline" href={RECONNECT_URL}>Reconnect Gmail</a> and approve the new permission before turning this on.
            </p>
          )}
        </section>

        {preview && <FollowUpPreview summary={preview} busyInquiryId={busyInquiryId} onDraftLead={draftLead} />}
        {queue && <FollowUpQueue rows={queue.rows} busyId={busyRowId} onAction={rowAction} />}
      </div>

      {toast && (
        <div role="status" className="fixed bottom-6 left-1/2 -translate-x-1/2 rounded-full px-4 py-2 text-sm" style={{ background: toast.ok ? T.greenBg : T.redBg, color: toast.ok ? T.green : T.red, border: `1px solid ${toast.ok ? T.greenBorder : T.redBorder}` }}>
          {toast.msg}
        </div>
      )}
    </main>
  );
}
