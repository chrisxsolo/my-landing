import { s } from "./ui";
import type { useGalleryUndo } from "./useGalleryUndo";
export function GalleryUndoNotice({ undo }: { undo: ReturnType<typeof useGalleryUndo> }) {
  if (!undo.pending && !undo.busy) return null;
  return <div role="status" className={s.notice}>
    {undo.busy ? "Restoring galleries…" : `${undo.pending!.length} ${undo.pending!.length === 1 ? "gallery updated" : "galleries updated"}.`}
    {undo.pending && <button className={`${s.button} ml-3`} disabled={undo.busy} onClick={() => void undo.restore()}>Undo</button>}
  </div>;
}
