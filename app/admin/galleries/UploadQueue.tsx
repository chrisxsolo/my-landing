"use client";
import { memo, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useAdminAuthed } from "@/lib/adminAuth";
import { uploadStore, type UploadRow } from "@/lib/galleries/client/uploadStore";
import { bytesLabel } from "@/lib/galleries/client/api";
import details from "./details.module.css";
import { s, galleryTheme } from "./ui";
export default function UploadQueue() {
  const authed = useAdminAuthed();
  const rows = useSyncExternalStore(
    uploadStore.subscribe,
    uploadStore.getSnapshot,
    uploadStore.getServerSnapshot,
  );
  const [open, setOpen] = useState(true);
  const [finishedOpen, setFinishedOpen] = useState(false);
  useEffect(() => {
    if (authed) uploadStore.initialize();
    uploadStore.setAuthenticated(authed);
  }, [authed]);
  if (!authed || !rows.length) return null;
  const active = rows.filter(
    (row) => !["ready", "failed", "canceled"].includes(row.state),
  ).length;
  const failed = rows.filter((row) => row.state === "failed").length;
  const needsAttention = active > 0 || failed > 0;
  const expanded = needsAttention ? open : finishedOpen;
  return (
    <aside
      className={details.queue}
      style={galleryTheme}
      aria-label="Photo upload queue"
    >
      <div className={s.actions} style={{ justifyContent: "space-between" }}>
        <strong>
          {active
            ? `${active} uploads in progress`
            : failed
              ? "Uploads need attention"
              : "Uploads complete"}
        </strong>
        <div className={s.actions}>
          <button
            onClick={() =>
              needsAttention ? setOpen(!open) : setFinishedOpen(!finishedOpen)
            }
            aria-expanded={expanded}
          >
            {expanded ? "Minimize" : "Details"}
          </button>
          {!active && (
            <button
              className={details.queueDismiss}
              onClick={() => uploadStore.clear()}
              aria-label="Dismiss upload notification"
              title="Dismiss upload notification"
            >
              ×
            </button>
          )}
        </div>
      </div>
      {expanded && (
        <>
          {active > 0 && (
            <p className={`${s.muted} ${s.small}`} style={{ margin: "10px 0" }}>
              Keep this browser open until every photograph is ready. Your
              browser prepares the previews. After a refresh, reselect the same
              originals to resume.
            </p>
          )}
          <div className={s.actions}>
            <label className={s.small}>
              Simultaneous uploads{" "}
              <select
                defaultValue={3}
                aria-label="Upload concurrency"
                onChange={(e) =>
                  uploadStore.setConcurrency(Number(e.target.value))
                }
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <button className={s.small} onClick={() => uploadStore.clear()}>
              Clear finished
            </button>
          </div>
          <UploadRows rows={rows} />
        </>
      )}
    </aside>
  );
}

// Only mount one page of links and progress bars. During large uploads the
// store frequently updates one file at a time, retaining the other references.
const PAGE_SIZE = 50;
function UploadRows({ rows }: { rows: UploadRow[] }) {
  const [selected, select] = useState<number | null>(null);
  const last = Math.ceil(rows.length / PAGE_SIZE) - 1;
  const firstActive = rows.findIndex(row => !["ready", "failed", "canceled"].includes(row.state));
  const focus = firstActive >= 0 ? firstActive : rows.findIndex(row => row.state === "failed");
  const current = Math.min(last, selected ?? Math.floor(Math.max(0, focus) / PAGE_SIZE));
  const start = current * PAGE_SIZE;
  return (
    <>
      {last > 0 && (
        <div className={s.actions}>
          <button disabled={current === 0} onClick={() => select(current - 1)}>Previous uploads</button>
          <span>{current + 1} / {last + 1}</span>
          <button disabled={current === last} onClick={() => select(current + 1)}>Next uploads</button>
          {selected !== null && <button onClick={() => select(null)}>Follow queue</button>}
        </div>
      )}
      <div className={details.queueRows}>
        {rows.slice(start, start + PAGE_SIZE).map(row => <QueueItem key={row.id} row={row} />)}
      </div>
    </>
  );
}

const QueueItem = memo(function QueueItem({ row }: { row: UploadRow }) {
  return (
    <div className={details.queueRow}>
      <div
        className={s.actions}
        style={{ justifyContent: "space-between" }}
      >
        <Link
          href={`/admin/galleries/${row.galleryId}`}
          style={{ maxWidth: "65%", overflowWrap: "anywhere" }}
        >
          {row.name}
        </Link>
        <span>
          {row.state === "reselect" ? "Reselect file" : row.state}
        </span>
      </div>
      <progress
        max={row.size}
        value={row.loaded}
        aria-label={`${row.name} progress`}
      />
      <div className={s.muted}>
        {bytesLabel(row.loaded)} / {bytesLabel(row.size)}
        {row.speed > 0 &&
          ` · ${bytesLabel(row.speed)}/s · ${Math.ceil((row.size - row.loaded) / row.speed)}s left`}
      </div>
      {row.error && (
        <p role="alert" style={{ color: "var(--g-red)" }}>
          {row.error}
        </p>
      )}
      {row.state === "failed" && (
        <div className={s.actions}>
          <button onClick={() => uploadStore.retry(row.id)}>
            Retry
          </button>
          {row.error?.includes("already") && (
            <button onClick={() => uploadStore.retry(row.id, true)}>
              Upload another copy
            </button>
          )}
        </div>
      )}
      {[
        "queued",
        "hashing",
        "uploading",
        "preparing",
        "reselect",
      ].includes(row.state) && (
        <button onClick={() => void uploadStore.cancel(row.id)}>
          Cancel
        </button>
      )}
    </div>
  );
});
