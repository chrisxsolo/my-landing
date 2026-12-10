"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useAdminAuthed } from "@/lib/adminAuth";
import { uploadStore } from "@/lib/galleries/client/uploadStore";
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
  useEffect(() => {
    if (authed) uploadStore.initialize();
    uploadStore.setAuthenticated(authed);
  }, [authed]);
  if (!authed || !rows.length) return null;
  const active = rows.filter(
    (row) => !["ready", "failed", "canceled"].includes(row.state),
  ).length;
  return (
    <aside
      className={details.queue}
      style={galleryTheme}
      aria-label="Photo upload queue"
    >
      <div className={s.actions} style={{ justifyContent: "space-between" }}>
        <strong>
          {active ? `${active} uploads in progress` : "Uploads complete"}
        </strong>
        <button onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? "Minimize" : "Expand"}
        </button>
      </div>
      {open && (
        <>
          <p className={`${s.muted} ${s.small}`} style={{ margin: "10px 0" }}>
            Keep this browser open until every photograph is ready. Your browser prepares the previews. After a refresh, reselect the same originals to resume.
          </p>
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
          <div className={details.queueRows}>
            {rows.map((row) => (
              <div key={row.id} className={details.queueRow}>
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
                {["queued", "hashing", "uploading", "preparing", "reselect"].includes(
                  row.state,
                ) && (
                  <button onClick={() => void uploadStore.cancel(row.id)}>
                    Cancel
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}
