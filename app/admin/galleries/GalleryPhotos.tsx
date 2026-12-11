"use client";
import { useState } from "react";
import { useGalleryPhotos } from "./useGalleryPhotos";
import type { AdminGallery, GallerySet } from "@/lib/galleries/types";
import { galleryApi, errorMessage } from "@/lib/galleries/client/api";
import UploadDropzone from "./UploadDropzone";
import PhotoGrid from "./PhotoGrid";
import SetDialog from "./SetDialog";
import { s, type Toast } from "./ui";
export default function GalleryPhotos({
  gallery,
  sets,
  reload,
  showToast,
}: {
  gallery: AdminGallery;
  sets: GallerySet[];
  reload: () => Promise<void>;
  showToast: Toast;
}) {
  const { photos, members, loading, error, setError, load } = useGalleryPhotos(
    gallery.id,
    showToast,
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [setId, setSetId] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<{
    action: "create" | "rename" | "delete";
    id?: string;
    name: string;
  }>();
  const base = `/api/admin/galleries/${gallery.id}`;
  const visible = setId
    ? photos.filter((photo) =>
        members.some(
          (member) => member.photo_id === photo.id && member.set_id === setId,
        ),
      )
    : photos;
  async function execute(body: unknown, path = "/photos", method = "PATCH") {
    setBusy(true);
    setError("");
    let saved = false;
    try {
      await galleryApi(base + path, body, method);
      saved = true;
      setSelected([]);
      await Promise.all([load(), reload()]);
      return true;
    } catch (e) {
      const message = saved
        ? `Your change was saved, but the gallery could not refresh. Reload the page. ${errorMessage(e)}`
        : errorMessage(e);
      setError(message);
      showToast(message, false);
      return saved;
    } finally {
      setBusy(false);
    }
  }
  async function reorder(from: string, to: string) {
    const ids = photos.map((photo) => photo.id);
    const start = ids.indexOf(from),
      end = ids.indexOf(to);
    if (start < 0 || end < 0 || start === end) return;
    const order = ids.filter((id) => id !== from);
    order.splice(end, 0, from);
    await execute({ action: "reorder", photo_ids: order });
  }
  async function sort(key: "filename" | "capture" | "upload") {
    const sorted = [...photos].sort((a, b) =>
      key === "filename"
        ? a.original_filename.localeCompare(b.original_filename, undefined, {
            numeric: true,
          })
        : String(
            key === "capture"
              ? (a.capture_date ?? a.created_at)
              : (a.uploaded_at ?? a.created_at),
          ).localeCompare(
            String(
              key === "capture"
                ? (b.capture_date ?? b.created_at)
                : (b.uploaded_at ?? b.created_at),
            ),
          ),
    );
    await execute({ action: "reorder", photo_ids: sorted.map((p) => p.id) });
  }
  async function reorderSet(direction: number) {
    const index = sets.findIndex((set) => set.id === setId);
    const destination = index + direction;
    if (index < 0 || destination < 0 || destination >= sets.length) return;
    const order = [...sets];
    [order[index], order[destination]] = [order[destination], order[index]];
    setBusy(true);
    try {
      for (let i = 0; i < order.length; i++)
        await galleryApi(
          `${base}/sets`,
          { id: order[i].id, sort_order: i },
          "PATCH",
        );
      await reload();
    } catch (e) {
      setError(errorMessage(e));
      showToast(errorMessage(e), false);
    } finally {
      setBusy(false);
    }
  }
  async function saveSet(event: React.FormEvent) {
    event.preventDefault();
    if (!dialog) return;
    const saved = await execute(
      dialog.action === "create"
        ? {
            name: dialog.name,
            sort_order: Math.max(-1, ...sets.map((set) => set.sort_order)) + 1,
          }
        : dialog.action === "rename"
          ? { id: dialog.id, name: dialog.name }
          : { id: dialog.id, confirm: true },
      "/sets",
      dialog.action === "create"
        ? "POST"
        : dialog.action === "rename"
          ? "PATCH"
          : "DELETE",
    );
    if (!saved) return;
    if (dialog.action === "delete") setSetId("");
    setDialog(undefined);
  }
  return (
    <>
      <div className={s.actions} style={{ justifyContent: "space-between" }}>
        <div className={s.actions}>
          <select
            aria-label="Photo set"
            className={s.input}
            style={{ width: 200 }}
            value={setId}
            onChange={(e) => {
              setSetId(e.target.value);
              setSelected([]);
            }}
          >
            <option value="">All photographs ({photos.length})</option>
            {sets.map((set) => (
              <option key={set.id} value={set.id}>
                {set.name} ({members.filter((m) => m.set_id === set.id).length})
              </option>
            ))}
          </select>
          <button
            className={s.button}
            onClick={() => setDialog({ action: "create", name: "" })}
          >
            ＋ New set
          </button>
          {setId && (
            <>
              <button
                className={s.button}
                onClick={() =>
                  setDialog({
                    action: "rename",
                    id: setId,
                    name: sets.find((s) => s.id === setId)!.name,
                  })
                }
              >
                Rename set
              </button>
              <button
                className={s.button}
                disabled={busy || sets[0]?.id === setId}
                aria-label="Move set earlier"
                onClick={() => void reorderSet(-1)}
              >
                ←
              </button>
              <button
                className={s.button}
                disabled={busy || sets[sets.length - 1]?.id === setId}
                aria-label="Move set later"
                onClick={() => void reorderSet(1)}
              >
                →
              </button>
              <button
                className={s.button}
                onClick={() =>
                  setDialog({
                    action: "delete",
                    id: setId,
                    name: sets.find((s) => s.id === setId)!.name,
                  })
                }
              >
                Delete set
              </button>
            </>
          )}
        </div>
        <select
          aria-label="Sort photographs"
          className={s.input}
          style={{ width: 160 }}
          value=""
          disabled={busy || !photos.length}
          onChange={(e) =>
            void sort(e.target.value as "filename" | "capture" | "upload")
          }
        >
          <option value="">Sort photographs</option>
          <option value="filename">Filename</option>
          <option value="capture">Capture date</option>
          <option value="upload">Upload date</option>
        </select>
      </div>
      <UploadDropzone galleryId={gallery.id} />
      {error && (
        <p role="alert" className={s.error}>
          {error} <button onClick={() => void load()}>Retry</button>
        </p>
      )}
      <div className={s.actions} style={{ marginBottom: 20 }}>
        <label className={s.check}>
          <input
            type="checkbox"
            checked={
              !!visible.length && visible.every((p) => selected.includes(p.id))
            }
            onChange={(e) =>
              setSelected(e.target.checked ? visible.map((p) => p.id) : [])
            }
          />
          Select all ({visible.length})
        </label>
        {!!selected.length && (
          <>
            <span className={s.small}>{selected.length} selected</span>
            <button
              className={s.button}
              disabled={busy}
              onClick={() =>
                void execute({ action: "hide", photo_ids: selected })
              }
            >
              Hide
            </button>
            <button
              className={s.button}
              disabled={busy}
              onClick={() =>
                void execute({ action: "show", photo_ids: selected })
              }
            >
              Show
            </button>
            <select
              aria-label="Destination set"
              className={s.input}
              style={{ width: 170 }}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            >
              <option value="">Remove from sets</option>
              {sets.map((set) => (
                <option key={set.id} value={set.id}>
                  {set.name}
                </option>
              ))}
            </select>
            <button
              className={s.button}
              disabled={busy}
              onClick={() =>
                void execute({
                  action: "move",
                  photo_ids: selected,
                  set_id: target || null,
                })
              }
            >
              Move
            </button>
            <button
              className={s.button}
              disabled={busy || !target}
              onClick={() =>
                void execute({
                  action: "copy",
                  photo_ids: selected,
                  set_id: target,
                })
              }
            >
              Copy
            </button>
            {selected.length === 1 && (
              <>
                <button
                  className={s.button}
                  disabled={busy}
                  onClick={() =>
                    void execute({ cover_photo_id: selected[0] }, "")
                  }
                >
                  Set gallery cover
                </button>
                {setId && (
                  <button
                    className={s.button}
                    disabled={busy}
                    onClick={() =>
                      void execute(
                        { id: setId, cover_photo_id: selected[0] },
                        "/sets",
                      )
                    }
                  >
                    Set collection cover
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>
      <PhotoGrid
        visible={visible}
        selected={selected}
        setSelected={setSelected}
        loading={loading}
        setId={setId}
        busy={busy}
        gallery={gallery}
        reorder={reorder}
      />
      {dialog && (
        <SetDialog
          dialog={dialog}
          setDialog={setDialog}
          busy={busy}
          saveSet={saveSet}
          error={error}
        />
      )}
    </>
  );
}
