"use client";
import { galleryApi, errorMessage, GalleryApiError } from "./api";
import { fileChecksum, uploadBlob, withRetry } from "./uploadTransport";
type UploadState =
  | "queued"
  | "hashing"
  | "uploading"
  | "processing"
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
}
interface Instructions {
  photo_id: string;
  status: string;
  mode?: "single" | "multipart";
  upload_url?: string;
  headers?: Record<string, string>;
  part_size?: number;
  parts?: { partNumber: number; bytes: number }[];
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
              state: ["ready", "canceled", "processing"].includes(row.state)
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
    const checksum = await fileChecksum(file);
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
    update(row.id, { photoId: current.photoId });
    if (["ready", "processing"].includes(instructions.status)) {
      update(row.id, {
        state: instructions.status as UploadState,
        loaded: file.size,
      });
      return;
    }
    update(row.id, { state: "uploading" });
    try {
      await transfer(current, file, instructions, control.signal);
    } catch (error) {
      if (!(error instanceof GalleryApiError && error.status === 412))
        throw error;
    }
    if (control.signal.aborted) return;
    await withRetry(() =>
      galleryApi(
        endpoint(current),
        { action: "complete" },
        "POST",
        control.signal,
      ),
    );
    if (control.signal.aborted) return;
    update(row.id, { state: "processing", loaded: file.size, speed: 0 });
    files.delete(row.id);
  } catch (error) {
    if (!control.signal.aborted)
      update(row.id, { state: "failed", error: errorMessage(error), speed: 0 });
  }
}
async function transfer(
  row: UploadRow,
  file: File,
  instructions: Instructions,
  signal: AbortSignal,
) {
  const started = Date.now();
  let completed = 0;
  const progress = (loaded: number) => {
    if (signal.aborted) return;
    update(row.id, {
      loaded: completed + loaded,
      speed:
        (completed + loaded) / Math.max(0.25, (Date.now() - started) / 1000),
    });
  };
  if (instructions.mode === "single") {
    await withRetry(() =>
      uploadBlob(
        instructions.upload_url!,
        file,
        instructions.headers ?? {},
        signal,
        progress,
      ),
    );
    return;
  }
  const size = instructions.part_size!;
  for (let part = 1; part <= Math.ceil(file.size / size); part++) {
    if (signal.aborted) throw new DOMException("Canceled", "AbortError");
    const blob = file.slice(
      (part - 1) * size,
      Math.min(part * size, file.size),
    );
    if (
      !instructions.parts?.some(
        (item) => item.partNumber === part && item.bytes === blob.size,
      )
    ) {
      await withRetry(async () => {
        const signed = await galleryApi<{
          upload_url: string;
          headers?: Record<string, string>;
        }>(
          endpoint(row),
          { action: "sign_part", part_number: part },
          "POST",
          signal,
        );
        await uploadBlob(
          signed.upload_url,
          blob,
          signed.headers ?? {},
          signal,
          progress,
        );
      });
    }
    completed += blob.size;
    progress(0);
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
        if (result.status === "ready") {
          update(row.id, { state: "ready", error: undefined });
          window.dispatchEvent(
            new CustomEvent("gallery-photos-updated", {
              detail: row.galleryId,
            }),
          );
        } else if (result.status === "failed")
          update(row.id, {
            state: "failed",
            error: "Image processing failed. Select the file again to retry.",
          });
      } catch (error) {
        update(row.id, { error: errorMessage(error) });
      }
    }
  } finally {
    polling = false;
  }
}
