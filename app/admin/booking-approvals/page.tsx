"use client";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { checkAuth } from "@/lib/adminAuth";
import type { Facts } from "@/lib/bookingApprovals/model";
import { formatCents } from "@/lib/invoices/money";
import { useInvoiceToast } from "../invoices/useInvoiceToast";
import { Queue } from "./Queue";
import { Documents, Summary } from "./Documents";
import { Fields } from "./Fields";
import { changed, initial, labels, path, request, theme, type Detail, type Price } from "./shared";
import s from "./approval.module.css";

const noop = () => undefined;
type Action = "sync" | "save" | "approve" | "retry" | "reconcile";
const base = (d: Detail) => ({ inquiry: d.person.id, email: d.person.email.trim().toLowerCase(), revision: d.row?.revision ?? 0 });
function useQuote(detail: Detail, facts: Facts, dirty: boolean) {
  const [result, setResult] = useState<{ facts: Facts; price?: Price; error?: string } | null>(null);
  useEffect(() => {
    if (detail.row?.intent || !facts.date || !facts.time || !facts.packageKey || !facts.location) return;
    let active = true;
    const task = setTimeout(
      () =>
        request<Price>("", { ...base(detail), action: "price", facts, saved: !dirty && detail.row?.state === "ready" })
          .then((price) => {
            if (active) setResult({ facts, price });
          })
          .catch((err) => {
            if (active) setResult({ facts, error: err.message });
          }),
      350,
    );
    return () => {
      active = false;
      clearTimeout(task);
    };
  }, [detail, facts, dirty]);
  if (!facts.date || !facts.time || !facts.packageKey || !facts.location)
    return { error: "Enter a package, date, time and location.", price: null };
  if (result?.facts !== facts) return { error: "Checking rates and availability…", price: null };
  return { error: result.error, price: result.price ?? null };
}
function useReview(data: Detail, update: (next: Detail) => void) {
  const [opened] = useState(() => Date.now());
  const [f, setFacts] = useState(() => initial(data));
  const [dirty, setDirty] = useState(false);
  const [latest, setLatest] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { notice, showToast } = useInvoiceToast(noop);
  const { price, error: validation } = useQuote(data, f, dirty);
  function patch(changes: Partial<Facts>) {
    setFacts((old) => ({ ...old, ...changes }));
    setDirty(true);
    setError("");
  }
  async function run(action: Action) {
    if (busy) return;
    const delivery = action === "approve" || action === "retry";
    if (
      action === "save" &&
      data.row?.state === "review" &&
      data.row.source &&
      !window.confirm("Have both sides confirmed these details after the latest message? This will replace any earlier draft terms.")
    )
      return;
    if (
      delivery &&
      (f.reason || action === "retry") &&
      !window.confirm("Send both documents for " + formatCents(data.row!.total!) + " to " + data.person.email + "?")
    )
      return;
    const extra = delivery
      ? { hash: data.preview?.hash, approval: true, seconds: Math.min(86400, Math.floor((Date.now() - opened) / 1000)) }
      : action === "save"
        ? { facts: f, confirmed: true }
        : {};
    setBusy(true);
    setError("");
    try {
      const next = await request<Detail>("", { ...base(data), action, ...extra });
      update(next);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Reload the booking to check its status.";
      setError(message);
      showToast(message, false);
      if (/reload|changed|stale/i.test(message)) {
        try {
          setLatest(await request<Detail>("?inquiry=" + data.person.id));
        } catch {
          setError(message + " Unable to compare the latest revision. Refresh before trying again.");
        }
      }
    } finally {
      setBusy(false);
    }
  }
  return { f, dirty, patch, busy, price, validation, error, notice, run, latest };
}
function Actions({ data, editor }: { data: Detail; editor: ReturnType<typeof useReview> }) {
  const { row, mode, preview } = data;
  const { dirty, busy, price, run, error } = editor;
  const ready =
    row?.state === "ready" &&
    !!preview &&
    !dirty &&
    price &&
    !price.stalePrice &&
    price.total === row.total &&
    price.deposit === row.deposit &&
    !preview?.blockers.length;
  const sending = row?.state === "sending" || row?.state === "unknown";
  return (
    <div className={s.actions}>
      {price?.stalePrice && <p className={s.warn}>Pricing or deadlines changed. Save again and review the updated documents.</p>}
      {error && (
        <p role="alert" className={s.warn}>
          {error} <a href={path + "?inquiry=" + data.person.id}>Reload</a>
        </p>
      )}
      {sending && <p className={s.warn}>Check Sent for a matching message. No resend while the outcome is uncertain.</p>}
      {row?.state === "failed" && <p className={s.warn}>Gmail rejected the message. Check the account before retrying.</p>}
      {!mode.send && <p className={s.muted}>Email delivery is disabled.</p>}
      {mode.shadow && <p>Shadow mode · evidence only</p>}
      <div className="flex flex-wrap justify-between items-center gap-2 mt-2">
        <div className="min-w-0">
          <strong>{data.person.email}</strong>
          <p className={s.muted}>
            {dirty ? "Unsaved changes" : row ? "Revision " + row.revision : "New review"}
            {busy ? " · Working…" : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!row?.intent && (
            <>
              <button disabled={busy || !price || mode.shadow || (!mode.gallery && !row?.preparation_id)} onClick={() => run("save")}>
                {row?.facts ? (row.state === "review" ? "Confirm revised terms" : "Save draft") : "Confirm & prepare"}
              </button>
              <button className={s.primary} disabled={!ready || !mode.send || busy || !!error} onClick={() => run("approve")}>
                Approve &amp; send both
              </button>
            </>
          )}
          {sending && (
            <button disabled={busy} onClick={() => run("reconcile")}>
              Check Gmail Sent
            </button>
          )}
          {row?.state === "failed" && (
            <button disabled={busy || !mode.send || row.attempts >= 3 || !!row.problem} onClick={() => run("retry")}>
              Retry rejected email
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
function Comparison({ current, latest }: { current: Facts; latest: Detail }) {
  const saved = initial(latest);
  const keys = (Object.keys(current) as (keyof Facts)[]).filter((k) => JSON.stringify(saved[k]) !== JSON.stringify(current[k]));
  const display = (key: keyof Facts, v: Facts[typeof key]) => {
    if (v == null || v === "") return "Default";
    if (typeof v === "number" && key !== "people") return formatCents(v);
    return typeof v === "object"
      ? Object.entries(v)
          .map(([k, n]) => k + " × " + n)
          .join(", ") || "None"
      : String(v);
  };
  return (
    <section className={s.warn}>
      <h2>
        Latest saved revision {latest.row?.revision} · {latest.person.email}
      </h2>
      {keys.map((k) => (
        <p key={k}>
          {k} · {display(k, current[k])} → {display(k, saved[k])}
        </p>
      ))}
      <p>{latest.row?.problem || (keys.length ? "Review the changes before reloading." : "Status or evidence changed. Reload to review.")}</p>
    </section>
  );
}
function Review({ data, update }: { data: Detail; update: (next: Detail) => void }) {
  const editor = useReview(data, update);
  const { row } = data;
  const { busy, dirty, price, f, patch, validation, run } = editor;
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-semibold">{data.person.name}</h1>
          <p className={row?.state === "ready" && !dirty ? s.good : s.muted}>
            {dirty ? "Unsaved changes" : labels[row?.state ?? "review"]} ·{" "}
            {row?.synced_at ? "Synced " + changed(row.synced_at) : "Manual review"}
          </p>
        </div>
        <button disabled={dirty || busy || row?.state === "sending"} onClick={() => run("sync")}>
          Sync Gmail
        </button>
      </header>
      {row?.problem && (
        <p role="alert" className={"mb-4 " + s.warn}>
          {row.problem}
        </p>
      )}
      {editor.latest?.row && editor.latest.row.revision !== row?.revision && <Comparison current={f} latest={editor.latest} />}
      {!data.mode.gallery && !row?.preparation_id && <p>Gallery preparation is paused. Use standalone editors for urgent bookings.</p>}
      {!row?.intent && (
        <fieldset className="min-w-0" disabled={busy}>
          <Fields f={f} patch={patch} price={price} />
        </fieldset>
      )}
      {validation && !row?.intent && (
        <p role="status" className={"py-3 " + s.warn}>
          {validation}
        </p>
      )}
      <Summary detail={data} price={price} dirty={dirty} />
      <Documents detail={data} dirty={dirty} />
      {!row?.facts && (
        <p className={"my-3 " + s.muted}>Confirm only after both sides agree. Preparing saves private drafts without sending email.</p>
      )}
      <Actions data={data} editor={editor} />
      {editor.notice}
    </>
  );
}
export default function BookingPage() {
  return (
    <Suspense fallback={<p>Loading booking…</p>}>
      <Workspace />
    </Suspense>
  );
}
function Workspace() {
  const [data, setData] = useState<Detail | null>(null);
  const query = useSearchParams().get("inquiry");
  const queue = !query;
  const [error, setError] = useState("");
  useEffect(() => {
    if (!checkAuth() || !query) return;
    request<Detail>("?inquiry=" + encodeURIComponent(query))
      .then((d) => {
        if (!d.mode.enabled) setError("Approvals paused. Use the standalone editors.");
        else setData(d);
      })
      .catch((err) => setError(err.message));
  }, [query]);
  return (
    <main className={"min-h-screen px-4 py-6 sm:py-10 " + s.surface} style={theme}>
      <div className="mx-auto max-w-3xl">
        <nav className="flex gap-5 mb-6 text-sm">
          <a href="/admin">Studio</a>
          {!queue && <a href={path}>Booking approvals</a>}
        </nav>
        {error ? (
          <p role="alert">{error}</p>
        ) : queue ? (
          <Queue />
        ) : data ? (
          <Review key={data.person.id + "-" + (data.row?.revision ?? 0)} data={data} update={setData} />
        ) : (
          <p>Loading booking…</p>
        )}
      </div>
    </main>
  );
}
