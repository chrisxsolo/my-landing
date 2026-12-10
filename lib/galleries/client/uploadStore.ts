"use client";
import { galleryApi, errorMessage, GalleryApiError } from "./api";
import { fileChecksum, withRetry } from "./uploadTransport";
import {
  serializedImageTask,
  uploadBrowserDerivatives,
} from "./imagePreparation";
import { transfer, type Instructions } from "./uploadTransfer";
type UploadState =
  | "queued"
  | "hashing"
  | "uploading"
  | "processing"
  | "preparing"
  | "ready"
  | "failed"
  | "reselect"
  | "canceled";
export interface UploadRow {
  id: string;
  galleryId: string;
  name: string;
  size: number;
  modified: number;
  checksum?: string;
  photoId?: string;
  state: UploadState;
  loaded: number;
  speed: number;
  error?: string;
  duplicate?: boolean;
  processing_mode?: "browser" | "worker";
}
const STORAGE_KEY = "draft_gallery_uploads";
const EMPTY: UploadRow[] = [];
let rows: UploadRow[] = EMPTY;
let concurrency = 3;
let active = 0;
let initialized = false;
let authenticated = false;
const listeners = new Set<() => void>();
const files = new Map<string, File>();
const controllers = new Map<string, AbortController>();
function emit(persist = true) {
  try {
    if (persist)
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(rows.map((row) => ({ ...row, speed: 0, loaded: 0 }))),
      );
  } catch (error) {
    console.error("[galleries] Could not save upload recovery metadata", error);
  }
  listeners.forEach((listener) => listener());
}
function update(id: string, patch: Partial<UploadRow>) {
  rows = rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
  emit(Object.keys(patch).some((key) => key !== "loaded" && key !== "speed"));
}
const endpoint = (row: UploadRow) =>
  `/api/admin/galleries/${row.galleryId}/uploads/${row.photoId}`;
export const uploadStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getSnapshot: () => rows,
  getServerSnapshot: () => EMPTY,
  setAuthenticated(value: boolean) {
    authenticated = value;
    if (value) {
      pump();
      return;
    }
    controllers.forEach((controller, id) => {
      controller.abort();
      update(id, {
        state: "failed",
        error: "Sign in again, then retry this upload.",
        speed: 0,
      });
    });
  },
  initialize() {
    if (initialized) return;
    initialized = true;
    try {
      const saved = JSON.parse(
        localStorage.getItem(STORAGE_KEY) || "[]",
      ) as UploadRow[];
      rows = Array.isArray(saved)
        ? saved
            .filter(
              (row) =>
                typeof row.id === "string" && typeof row.galleryId === "string",
            )
            .map((row) => ({
              ...row,
              loaded: 0,
              speed: 0,
              state:
                row.processing_mode === "browser" &&
                !["ready", "canceled"].includes(row.state)
                  ? "reselect"
                  : ["ready", "canceled", "processing"].includes(row.state)
                    ? row.state
                    : "reselect",
            }))
        : [];
    } catch (error) {
      console.error("[galleries] Could not restore upload queue", error);
    }
    emit();
    setInterval(() => {
      void pollProcessing();
    }, 3000);
  },
  enqueue(galleryId: string, selected: File[], duplicate = false) {
    for (const file of selected) {
      const previous = rows.find(
        (row) =>
          row.galleryId === galleryId &&
          row.name === file.name &&
          row.size === file.size &&
          row.modified === file.lastModified &&
          ["reselect", "failed", "canceled"].includes(row.state),
      );
      const id = previous?.id ?? crypto.randomUUID();
      files.set(id, file);
      const row: UploadRow = {
        ...previous,
        id,
        galleryId,
        name: file.name,
        size: file.size,
        modified: file.lastModified,
        state: "queued",
        loaded: 0,
        speed: 0,
        error: undefined,
        duplicate,
      };
      rows = previous
        ? rows.map((item) => (item.id === id ? row : item))
        : [...rows, row];
    }
    emit();
    pump();
  },
  setConcurrency(value: number) {
    concurrency = Math.max(1, Math.min(6, value));
    pump();
  },
  async cancel(id: string) {
    const row = rows.find((item) => item.id === id);
    if (!row) return;
    controllers.get(id)?.abort();
    update(id, { state: "canceled", error: undefined });
    files.delete(id);
    if (row.photoId) {
      try {
        await galleryApi(endpoint(row), { action: "cancel" });
      } catch (error) {
        update(id, { error: errorMessage(error) });
      }
    }
  },
  cancelGallery(galleryId: string) {
    const ids = new Set(rows.filter(row => row.galleryId === galleryId &&
      !["ready", "canceled"].includes(row.state)).map(row => row.id));
    if (!ids.size) return;
    ids.forEach(id => {
      controllers.get(id)?.abort();
      files.delete(id);
    });
    rows = rows.map(row => ids.has(row.id) ? { ...row, state: "canceled", error: undefined, speed: 0 } : row);
    emit();
  },
  retry(id: string, duplicate = false) {
    if (!files.has(id)) {
      update(id, {
        state: "reselect",
        error: "Select the same original file to resume.",
      });
      return;
    }
    update(id, {
      state: "queued",
      error: undefined,
      duplicate,
      ...(duplicate ? { photoId: undefined } : {}),
    });
    pump();
  },
  clear() {
    rows
      .filter((row) => ["ready", "failed", "canceled"].includes(row.state))
      .forEach((row) => files.delete(row.id));
    rows = rows.filter(
      (row) => !["ready", "failed", "canceled"].includes(row.state),
    );
    emit();
  },
};
function pump() {
  if (!authenticated) return;
  while (active < concurrency) {
    const row = rows.find(
      (item) => item.state === "queued" && files.has(item.id),
    );
    if (!row) return;
    active++;
    update(row.id, { state: "hashing" });
    const control = new AbortController();
    controllers.set(row.id, control);
    void processFile(row, control).finally(() => {
      active--;
      if (controllers.get(row.id) === control) controllers.delete(row.id);
      pump();
    });
  }
}
async function processFile(row: UploadRow, control: AbortController) {
  try {
    const file = files.get(row.id)!;
    const checksum = await serializedImageTask(() => fileChecksum(file, control.signal));
    if (control.signal.aborted) return;
    if (row.checksum && row.checksum !== checksum)
      throw new Error(
        "This file differs from the original. Choose the original file to resume.",
      );
    update(row.id, { checksum });
    const instructions = await withRetry(() =>
      galleryApi<Instructions>(
        `/api/admin/galleries/${row.galleryId}/photos`,
        {
          filename: file.name,
          mime_type: file.type || "image/jpeg",
          size_bytes: file.size,
          checksum,
          allow_duplicate: row.duplicate,
        },
        "POST",
        control.signal,
      ),
    );
    if (control.signal.aborted) return;
    const current = { ...row, photoId: instructions.photo_id };
    update(row.id, {
      photoId: current.photoId,
      processing_mode: instructions.processing_mode,
    });
    if (
      instructions.status === "ready" ||
      (instructions.status === "processing" &&
        instructions.processing_mode !== "browser")
    ) {
      update(row.id, {
        state: instructions.status as UploadState,
        loaded: file.size,
      });
      files.delete(row.id);
      return;
    }
    update(row.id, { state: "uploading" });
    try {
      if (instructions.status !== "processing")
        await transfer(current, file, instructions, control.signal, update);
    } catch (error) {
      if (!(error instanceof GalleryApiError && error.status === 412))
        throw error;
    }
    if (control.signal.aborted) return;
    const completion = await withRetry(() =>
      galleryApi<Instructions>(
        endpoint(current),
        { action: "complete" },
        "POST",
        control.signal,
      ),
    );
    if (control.signal.aborted) return;
    if (completion.processing_mode === "browser") {
      update(row.id, {
        state: "preparing",
        loaded: file.size,
        speed: 0,
        processing_mode: "browser",
      });
      await uploadBrowserDerivatives(
        endpoint(current),
        file,
        control.signal,
        completion.derivative_sizes ?? instructions.derivative_sizes,
      );
      if (control.signal.aborted) return;
      update(row.id, { state: "ready", error: undefined });
      window.dispatchEvent(
        new CustomEvent("gallery-photos-updated", { detail: row.galleryId }),
      );
    } else update(row.id, { state: "processing", loaded: file.size, speed: 0 });
    files.delete(row.id);
  } catch (error) {
    if (!control.signal.aborted)
      update(row.id, { state: "failed", error: errorMessage(error), speed: 0 });
  }
}
let polling = false;
async function pollProcessing() {
  if (polling || !authenticated) return;
  polling = true;
  try {
    for (const row of rows.filter((item) => item.state === "processing")) {
      if (!authenticated) break;
      try {
        const result = await galleryApi<Instructions>(endpoint(row), {
          action: "resume",
        });
        if (rows.find(item => item.id === row.id) !== row) continue;
        if (result.status === "ready") {
          update(row.id, { state: "ready", error: undefined });
          window.dispatchEvent(
            new CustomEvent("gallery-photos-updated", {
              detail: row.galleryId,
            }),
          );
        } else if (result.requires_browser)
          update(row.id, {
            state: "reselect",
            processing_mode: "browser",
            error:
              "Reselect the original photograph to finish preparing its previews.",
          });
        else if (result.status === "failed")
          update(row.id, {
            state: "failed",
            error: "Image processing failed. Select the file again to retry.",
          });
      } catch (error) {
        if (rows.find(item => item.id === row.id) === row)
          update(row.id, { error: errorMessage(error) });
      }
    }
  } finally {
    polling = false;
  }
}
