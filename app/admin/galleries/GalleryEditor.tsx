"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AdminGallery, GallerySet } from "@/lib/galleries/types";
import { galleryApi, errorMessage } from "@/lib/galleries/client/api";
import GalleryPhotos from "./GalleryPhotos";
import GallerySettings from "./GallerySettings";
import { Shell, Modal, s } from "./ui";
interface EditorData {
  gallery: AdminGallery & { purging_at?: string | null };
  sets: GallerySet[];
  activity: { id: string; event: string; created_at: string }[];
}
export default function GalleryEditor({ id }: { id: string }) {
  const router = useRouter();
  const [data, setData] = useState<EditorData>();
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [tab, setTab] = useState("photos");
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [share, setShare] = useState("");
  const showToast = useCallback((message: string, success = true) => {
    if (success) setToast(message);
    else setError(message);
  }, []);
  const load = useCallback(async () => {
    const result = await galleryApi<EditorData>(`/api/admin/galleries/${id}`);
    setData(result);
  }, [id]);
  useEffect(() => {
    void load().catch((e) => setError(errorMessage(e)));
  }, [load]);
  async function action(name: string) {
    setBusy(true);
    setError("");
    try {
      const result = await galleryApi<{
        gallery?: AdminGallery;
        path?: string;
        job_id?: string;
      }>(`/api/admin/galleries/${id}`, {
        action: name,
        ...(confirmation ? { confirmation } : {}),
      });
      if (name === "duplicate" && result.gallery) {
        router.push(`/admin/galleries/${result.gallery.id}`);
        return;
      }
      if (result.path) setShare(`${window.location.origin}${result.path}`);
      else {
        await load();
        setToast(
          name === "purge"
            ? "Permanent deletion started"
            : name === "publish"
              ? "Gallery published. No email was sent."
              : "Gallery updated",
        );
      }
      setConfirm("");
      setConfirmation("");
      setMore(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(share);
      setToast("Secure link copied");
    } catch (e) {
      setError(
        `Copy failed. Select and copy the link below. ${errorMessage(e)}`,
      );
    }
  }
  if (!data)
    return (
      <Shell>
        <Link href="/admin/galleries">← Client Galleries</Link>
        {error ? (
          <p role="alert" className={s.error}>
            {error}{" "}
            <button
              onClick={() =>
                void load().catch((e) => setError(errorMessage(e)))
              }
            >
              Retry
            </button>
          </p>
        ) : (
          <p role="status" className={s.notice}>
            Opening gallery…
          </p>
        )}
      </Shell>
    );
  const { gallery, sets } = data;
  const locked = gallery.status === "deleted" || gallery.status === "archived";
  const expected =
    confirm === "purge" ? `PERMANENTLY DELETE ${gallery.title}` : gallery.title;
  return (
    <Shell>
      <Link className={s.small} href="/admin/galleries">
        ← Client Galleries
      </Link>
      <header className={s.sticky}>
        <div className={s.top} style={{ marginBottom: 0 }}>
          <div>
            <div className={s.actions} style={{ marginBottom: 8 }}>
              <p className={s.eyebrow} style={{ margin: 0 }}>
                Collection
              </p>
              <span className={s.badge}>{gallery.status}</span>
              {gallery.is_practice && <span className={s.badge}>Practice</span>}
            </div>
            <h1 className={s.heading}>{gallery.title}</h1>
          </div>
          <div className={s.actions}>
            <a
              className={s.button}
              href={`/gallery/${gallery.slug}?preview=1`}
              target="_blank"
              rel="noreferrer"
            >
              Preview ↗
            </a>
            {!locked && (
              <>
                <button
                  disabled={busy || gallery.status !== "published"}
                  className={s.button}
                  onClick={() => void action("share")}
                >
                  Share
                </button>
                <button
                  disabled={busy}
                  className={`${s.button} ${s.primary}`}
                  onClick={() =>
                    void action(
                      gallery.status === "published" ? "unpublish" : "publish",
                    )
                  }
                >
                  {busy
                    ? "Working…"
                    : gallery.status === "published"
                      ? "Unpublish"
                      : "Publish gallery"}
                </button>
              </>
            )}
            {locked && (
              <button
                className={`${s.button} ${s.primary}`}
                disabled={busy || !!gallery.purging_at}
                onClick={() => void action("restore")}
              >
                {gallery.purging_at
                  ? "Deletion in progress"
                  : "Restore to draft"}
              </button>
            )}
            <button
              className={s.button}
              aria-label="More gallery actions"
              aria-expanded={more}
              onClick={() => setMore(!more)}
            >
              •••
            </button>
          </div>
        </div>
        {more && (
          <div
            className={s.actions}
            style={{ justifyContent: "flex-end", marginTop: 15 }}
          >
            <button
              className={s.button}
              disabled={busy || !!gallery.purging_at}
              onClick={() => setConfirm("duplicate")}
            >
              Duplicate structure
            </button>
            {!locked && (
              <button
                className={s.button}
                disabled={busy}
                onClick={() => setConfirm("archive")}
              >
                Archive
              </button>
            )}
            {gallery.status !== "deleted" ? (
              <button
                className={`${s.button} ${s.danger}`}
                disabled={busy}
                onClick={() => setConfirm("delete")}
              >
                Move to trash
              </button>
            ) : (
              <button
                className={`${s.button} ${s.danger}`}
                disabled={busy || !!gallery.purging_at}
                onClick={() => setConfirm("purge")}
              >
                Permanently delete
              </button>
            )}
          </div>
        )}
      </header>
      {toast && (
        <div role="status" className={s.notice}>
          {toast}{" "}
          <button onClick={() => setToast("")} className="underline ml-3">
            Dismiss
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className={s.error}>
          {error} <button onClick={() => setError("")}>Dismiss</button>
        </p>
      )}
      {locked ? (
        <div className={s.empty}>
          <h2>
            {gallery.purging_at
              ? "Permanent deletion is underway"
              : gallery.status === "deleted"
                ? "This gallery is in the trash"
                : "This gallery is archived"}
          </h2>
          <p>
            {gallery.purging_at
              ? "Restoration is no longer available."
              : "Clients cannot access this gallery. Restore it to draft to edit or publish again."}
          </p>
        </div>
      ) : (
        <>
          <nav className={s.tabs} aria-label="Gallery editor">
            <button
              className={`${s.tab} ${tab === "photos" ? s.active : ""}`}
              onClick={() => setTab("photos")}
            >
              Photos
            </button>
            <button
              className={`${s.tab} ${tab === "settings" ? s.active : ""}`}
              onClick={() => setTab("settings")}
            >
              Settings
            </button>
          </nav>
          {tab === "photos" ? (
            <GalleryPhotos
              gallery={gallery}
              sets={sets}
              reload={load}
              showToast={showToast}
            />
          ) : (
            <GallerySettings
              key={gallery.id}
              gallery={gallery}
              onSave={(updated) => setData({ ...data, gallery: updated })}
              showToast={showToast}
            />
          )}
        </>
      )}
      {confirm && (
        <Modal
          title={
            confirm === "duplicate"
              ? "Duplicate gallery structure?"
              : confirm === "archive"
                ? "Archive gallery?"
                : confirm === "purge"
                  ? "Permanently delete gallery?"
                  : "Move gallery to trash?"
          }
          close={() => {
            setConfirm("");
            setConfirmation("");
          }}
        >
          <p className={s.muted}>
            {confirm === "duplicate"
              ? "Creates a new draft with the same settings and empty sets. Photographs are not copied."
              : confirm === "purge"
                ? "This irreversibly deletes all originals, previews, and gallery records. The trash retention period must have elapsed. This cannot be undone."
                : "Client access stops immediately. You can restore the gallery to draft later."}
          </p>
          {confirm !== "duplicate" && (
            <label className={s.field} style={{ marginTop: 20 }}>
              Type “{expected}” to confirm
              <input
                className={s.input}
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
              />
            </label>
          )}
          {error && (
            <p role="alert" className={s.error}>
              {error}
            </p>
          )}
          <button
            className={`${s.button} ${s.primary}`}
            style={{ marginTop: 20 }}
            disabled={
              busy || (confirm !== "duplicate" && confirmation !== expected)
            }
            onClick={() => void action(confirm)}
          >
            {busy ? "Working…" : "Confirm"}
          </button>
        </Modal>
      )}
      {share && (
        <Modal title="Share this gallery" close={() => setShare("")}>
          <p className={s.muted}>
            This secure invitation is valid for 14 days. Anyone you give it to
            can open the gallery. No email has been sent.
          </p>
          <label className={s.field} style={{ marginTop: 20 }}>
            Secure gallery link
            <input
              readOnly
              className={s.input}
              value={share}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <button
            className={`${s.button} ${s.primary}`}
            style={{ marginTop: 20 }}
            onClick={() => void copy()}
          >
            Copy secure link
          </button>
        </Modal>
      )}
    </Shell>
  );
}
