"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AdminGallery, GallerySet } from "@/lib/galleries/types";
import { galleryApi, errorMessage } from "@/lib/galleries/client/api";
import { uploadStore } from "@/lib/galleries/client/uploadStore";
import GalleryShareDialog from "./GalleryShareDialog";
import PurgeProgress from "./PurgeProgress";
import EditorTabs from "./EditorTabs";
import { useGalleryUndo } from "./useGalleryUndo";
import { GalleryUndoNotice } from "./GalleryUndoNotice";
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
  const [share, setShare] = useState<{
    link: string;
    password: string | null;
  }>();
  const showToast = useCallback((message: string, success = true) => {
    if (success) setToast(message);
    else setError(message);
  }, []);
  const loadVersion = useRef(0);
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    const result = await galleryApi<EditorData>(`/api/admin/galleries/${id}`);
    if (["deleted", "archived"].includes(result.gallery.status))
      uploadStore.cancelGallery(id);
    if (version === loadVersion.current) setData(result);
  }, [id]);
  useEffect(() => {
    void load().catch((e) => setError(errorMessage(e)));
  }, [load]);
  const undo = useGalleryUndo(load, showToast);
  async function action(name: string) {
    setBusy(true);
    setError("");
    try {
      const result = await galleryApi<{
        gallery?: AdminGallery;
        path?: string;
        password?: string | null;
        job_id?: string;
      }>(`/api/admin/galleries/${id}`, {
        action: name,
        ...(["archive", "unpublish"].includes(name) ? { expected_updated_at: data?.gallery.updated_at } : {}),
        ...(confirmation ? { confirmation } : {}),
      });
      if (["unpublish", "archive"].includes(name) && data?.gallery && result.gallery)
        undo.offer([{ before: data.gallery, after: result.gallery }]);
      else undo.offer([]);
      if (name === "duplicate" && result.gallery) {
        router.push(`/admin/galleries/${result.gallery.id}`);
        return;
      }
      if (result.path) {
        await load();
        setShare({
          link: `${window.location.origin}${result.path}`,
          password: result.password ?? null,
        });
      } else {
        await load();
        setToast(
          name === "purge"
            ? "Permanent deletion started"
            : name === "publish"
              ? "Gallery published. No email was sent."
              : name === "delete"
                ? "Gallery moved to trash. Storage cleanup has started."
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
                  disabled={undo.busy || busy || gallery.status !== "published"}
                  className={s.button}
                  onClick={() => void action("share")}
                >
                  Share
                </button>
                <button
                  disabled={undo.busy || busy}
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
                disabled={undo.busy || busy || !!gallery.purging_at}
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
              disabled={undo.busy || busy || !!gallery.purging_at}
              onClick={() => setConfirm("duplicate")}
            >
              Duplicate structure
            </button>
            {!locked && (
              <button
                className={s.button}
                disabled={undo.busy || busy}
                onClick={() => setConfirm("archive")}
              >
                Archive
              </button>
            )}
            {gallery.status !== "deleted" ? (
              <button
                className={`${s.button} ${s.danger}`}
                disabled={undo.busy || busy}
                onClick={() => setConfirm("delete")}
              >
                Move to trash
              </button>
            ) : (
              <button
                className={`${s.button} ${s.danger}`}
                disabled={undo.busy || busy || !!gallery.purging_at}
                onClick={() => setConfirm("purge")}
              >
                Permanently delete
              </button>
            )}
          </div>
        )}
      </header>
      <GalleryUndoNotice undo={undo} />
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
      {locked && (
        <div className={s.notice}>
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
      )}
      {gallery.purging_at && (
        <PurgeProgress
          id={gallery.id}
          showToast={showToast}
          complete={() => router.push("/admin/galleries")}
        />
      )}
      <EditorTabs
        gallery={gallery}
        sets={sets}
        tab={tab}
        setTab={setTab}
        reload={load}
        onSave={(updated) => {
          loadVersion.current++;
          setData((current) =>
            current ? { ...current, gallery: updated } : current,
          );
        }}
        showToast={showToast}
      />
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
                : confirm === "delete"
                  ? "Moving to trash permanently removes the originals, previews, downloads, and gallery records. Storage cleanup starts immediately. This cannot be undone."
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
              undo.busy || busy || (confirm !== "duplicate" && confirmation !== expected)
            }
            onClick={() => void action(confirm)}
          >
            {busy ? "Working…" : "Confirm"}
          </button>
        </Modal>
      )}
      {share && (
        <GalleryShareDialog
          gallery={gallery}
          link={share.link}
          password={share.password}
          close={() => setShare(undefined)}
          showToast={showToast}
          reload={load}
        />
      )}
    </Shell>
  );
}
