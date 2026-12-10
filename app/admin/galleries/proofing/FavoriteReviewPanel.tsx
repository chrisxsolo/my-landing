"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AdminGallery } from "@/lib/galleries/types";
import type { FavoriteList } from "@/lib/galleries/proofing/types";
import {
  exportFavorites,
  type FavoriteExportFormat,
} from "@/lib/galleries/proofing/export";
import {
  errorMessage,
  galleryApi,
  GalleryApiError,
} from "@/lib/galleries/client/api";
import FavoriteThumbnail from "@/app/gallery/favorites/FavoriteThumbnail";
import { Field, Modal, s, type Toast } from "../ui";
import styles from "./proofing.module.css";
export function FavoriteReviewPanel({
  gallery,
  showToast,
  reload,
}: {
  gallery: AdminGallery;
  showToast: Toast;
  reload?: () => void | Promise<void>;
}) {
  const [lists, setLists] = useState<FavoriteList[]>([]);
  const [activeId, setActiveId] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [setName, setSetName] = useState<string | null>(null);
  const inFlight = useRef(false);
  const base = `/api/admin/galleries/${gallery.id}/favorites`;
  const readonly =
    gallery.status === "archived" || gallery.status === "deleted";
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const result = await galleryApi<{ lists: FavoriteList[] }>(
        base,
        undefined,
        "GET",
        signal,
      );
      if (!signal?.aborted) {
        setLists(result.lists);
        setActiveId((old) =>
          result.lists.some((list) => list.id === old)
            ? old
            : (result.lists[0]?.id ?? ""),
        );
      }
    },
    [base],
  );
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal)
      .catch((cause) => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [load]);
  const active = lists.find((list) => list.id === activeId);
  async function mutate(action: string, name?: string) {
    if (!active || readonly || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const value = await galleryApi<{ list: FavoriteList }>(
        `${base}/${active.id}`,
        {
          action,
          expected_revision: active.revision,
          ...(name ? { name } : {}),
        },
        "PATCH",
      );
      setLists((old) =>
        old.map((list) => (list.id === value.list.id ? value.list : list)),
      );
      setSetName(null);
      showToast(
        action === "create_set"
          ? "Gallery set created from the selected photographs"
          : "Selection list updated",
      );
      if (action === "create_set") await reload?.();
    } catch (cause) {
      if (cause instanceof GalleryApiError && cause.status === 409)
        await load().catch((refreshError) =>
          setError(errorMessage(refreshError)),
        );
      const message = errorMessage(cause);
      setError(message);
      showToast(message, false);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  async function copy(format: FavoriteExportFormat) {
    if (!active) return;
    try {
      await navigator.clipboard.writeText(exportFavorites(active, format));
      showToast("Selection export copied");
    } catch (cause) {
      const message = errorMessage(cause);
      setError(message);
      showToast(message, false);
    }
  }
  const duplicates = active
    ? new Set(active.items.map((item) => item.filename)).size !==
      active.items.length
    : false;
  return (
    <section className={styles.review}>
      <p className={s.eyebrow}>The client’s eye</p>
      <h2>Favorite lists & selections</h2>
      <p className={s.notice}>
        Emails are client-provided labels, not verified identities. All
        browser-owned lists for this gallery appear here.
      </p>
      {loading && <p role="status">Loading selections…</p>}
      {!loading && !lists.length && (
        <p className={s.empty}>No favorite lists yet.</p>
      )}
      {!!lists.length && (
        <Field label="Client list">
          <select
            disabled={busy}
            className={s.input}
            value={activeId}
            onChange={(e) => setActiveId(e.target.value)}
          >
            {lists.map((list) => (
              <option key={list.id} value={list.id}>
                {list.name} · {list.items.length} · {list.status}
                {list.locked ? " · locked" : ""}
              </option>
            ))}
          </select>
        </Field>
      )}
      {active && (
        <>
          <div className={styles.summary}>
            <div>
              <h3>{active.name}</h3>
              <p>
                {active.email || "No email supplied"} · {active.items.length}{" "}
                photographs
              </p>
              <p>
                {active.status}
                {active.locked ? " · Locked" : ""}
                {active.submitted_at
                  ? ` · Submitted ${new Date(active.submitted_at).toLocaleString()}`
                  : ""}
              </p>
            </div>
            {!readonly && (
              <div className={styles.actions}>
                <button
                  className={s.button}
                  disabled={busy || active.status !== "submitted"}
                  onClick={() => void mutate("reviewed")}
                >
                  Mark reviewed
                </button>
                <button
                  className={s.button}
                  disabled={busy || active.locked}
                  onClick={() => void mutate("lock")}
                >
                  Lock list
                </button>
                <button
                  className={s.button}
                  disabled={
                    busy || (!active.locked && active.status === "draft")
                  }
                  onClick={() => void mutate("reopen")}
                >
                  Reopen list
                </button>
                <button
                  className={s.button}
                  disabled={busy || !active.items.length}
                  onClick={() => setSetName(active.name)}
                >
                  Create gallery set
                </button>
              </div>
            )}
          </div>
          {readonly && (
            <p className={s.notice}>
              Archived gallery · selections are read-only. Restore the gallery
              to make changes.
            </p>
          )}
          {duplicates && (
            <p role="status" className={s.notice}>
              Duplicate filenames detected. Filename searches may match more
              than one photograph; review the selection thumbnails before
              editing.
            </p>
          )}
          <div className={styles.exports}>
            {(
              [
                ["filenames", "Exact filenames"],
                ["lightroom", "Lightroom search"],
                ["csv", "CSV with notes"],
              ] as const
            ).map(([format, label]) => (
              <div key={format}>
                <a
                  className={s.button}
                  href={`${base}/${active.id}/export?format=${format}`}
                  download
                >
                  {label} ↓
                </a>
                <button className={s.button} onClick={() => void copy(format)}>
                  Copy {label.toLowerCase()}
                </button>
              </div>
            ))}
          </div>
          <div className={styles.grid}>
            {active.items.map((item) => (
              <article key={item.photo_id}>
                <FavoriteThumbnail
                  item={item}
                  photoUrl={`/api/galleries/${encodeURIComponent(gallery.slug)}/photos/${item.photo_id}?preview=1`}
                />
                <div>
                  <strong>{item.filename || "Unavailable photograph"}</strong>
                  {!item.available && (
                    <p>Hidden or unavailable to the client</p>
                  )}
                  {item.note && <p className={styles.note}>{item.note}</p>}
                </div>
              </article>
            ))}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className={s.error}>
          {error}{" "}
          <button
            onClick={() =>
              void load().catch((cause) => setError(errorMessage(cause)))
            }
          >
            Refresh lists
          </button>
        </p>
      )}
      {setName !== null && (
        <Modal title="Create a gallery set" close={() => setSetName(null)}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void mutate("create_set", setName);
            }}
          >
            <p className={s.notice}>
              References the selected photographs in a new gallery set without
              duplicating files.
            </p>
            <Field label="Set name">
              <input
                required
                maxLength={120}
                className={s.input}
                value={setName}
                onChange={(e) => setSetName(e.target.value)}
              />
            </Field>
            {error && (
              <p role="alert" className={s.error}>
                {error}
              </p>
            )}
            <button className={`${s.button} ${s.primary}`} disabled={busy}>
              Create set
            </button>
          </form>
        </Modal>
      )}
    </section>
  );
}
export default FavoriteReviewPanel;
