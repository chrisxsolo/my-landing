"use client";
import { useRef } from "react";
import type { AdminGallery } from "@/lib/galleries/types";
import { galleryApi } from "@/lib/galleries/client/api";
import { galleryBulkActions } from "../bulk/actions";
import type { BulkResult } from "../bulk/runBulkAction";
import type { GalleryUndoEntry } from "./useGalleryUndo";
export function useGalleryBulkUndo(offer: (entries: GalleryUndoEntry[]) => void) {
  const snapshots = useRef(new Map<string, GalleryUndoEntry>());
  const actions = galleryBulkActions.map(action => ({
    ...action,
    perform: async (row: AdminGallery, reason: string) => {
      const reversible = ["archive", "unpublish"].includes(action.id);
      const result = await (reversible
        ? galleryApi(`/api/admin/galleries/${row.id}`, { action: action.id, confirmation: row.title, expected_updated_at: row.updated_at })
        : action.perform(row, reason)) as { gallery: AdminGallery };
      if (reversible && result.gallery)
        snapshots.current.set(row.id, { before: row, after: result.gallery });
      return result;
    },
  }));
  function completed(actionId: string, _rows: AdminGallery[], outcome: BulkResult) {
    const entries = outcome.succeeded.flatMap(id => snapshots.current.get(id) ? [snapshots.current.get(id)!] : []);
    offer(["archive", "unpublish"].includes(actionId) ? entries : []);
    snapshots.current.clear();
  }
  return { actions, completed };
}
