"use client";
import { useEffect, useRef, useState } from "react";
import type { AdminGallery } from "@/lib/galleries/types";
import { errorMessage, galleryApi } from "@/lib/galleries/client/api";
import type { Toast } from "./ui";
export interface GalleryUndoEntry { before: AdminGallery; after: AdminGallery }
const UNDO_WINDOW_MS = 10_000;
export function useGalleryUndo(onChanged: () => void | Promise<void>, showToast: Toast) {
  const [pending, setPending] = useState<GalleryUndoEntry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef(false);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  function offer(entries: GalleryUndoEntry[]) {
    if (timer.current) clearTimeout(timer.current);
    const eligible = entries.filter(({ before, after }) => before.status !== "deleted" && before.status !== after.status && ["draft", "archived"].includes(after.status));
    setPending(eligible.length ? eligible : null);
    timer.current = setTimeout(() => setPending(null), UNDO_WINDOW_MS);
  }
  async function restore() {
    if (!pending || running.current) return;
    running.current = true;
    setBusy(true);
    if (timer.current) clearTimeout(timer.current);
    const entries = pending;
    setPending(null);
    const errors: string[] = [];
    let restored = 0;
    for (const { before, after } of entries) {
      try {
        await galleryApi(`/api/admin/galleries/${before.id}`, {
          action: before.status === "published" ? "publish" : "restore",
          expected_updated_at: after.updated_at,
        });
        restored++;
      } catch (error) {
        console.error("[galleries] undo", error);
        errors.push(`${before.title}: ${errorMessage(error)}`);
      }
    }
    try {
      await onChanged();
      showToast(errors.length ? `${restored} restored. ${errors.join(" ")}` : `${restored} ${restored === 1 ? "gallery" : "galleries"} restored. No email was sent.`, !errors.length);
    } catch (error) {
      console.error("[galleries] undo refresh", error);
      showToast(`Restoration finished, but refresh failed: ${errorMessage(error)}`, false);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { pending, busy, offer, restore };
}
