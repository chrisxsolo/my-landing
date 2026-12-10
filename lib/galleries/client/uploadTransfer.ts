import { galleryApi } from "./api";
import { uploadBlob, withRetry } from "./uploadTransport";
import type { UploadRow } from "./uploadStore";
export interface Instructions {
  derivative_sizes?: Record<import("../types").Derivative, number>;
  processing_mode?: "browser" | "worker";
  requires_browser?: boolean;
  photo_id: string;
  status: string;
  mode?: "single" | "multipart";
  upload_url?: string;
  headers?: Record<string, string>;
  part_size?: number;
  parts?: { partNumber: number; bytes: number }[];
}
const endpoint = (row: UploadRow) =>
  `/api/admin/galleries/${row.galleryId}/uploads/${row.photoId}`;
export async function transfer(
  row: UploadRow,
  file: File,
  instructions: Instructions,
  signal: AbortSignal,
  update: (id: string, patch: Partial<UploadRow>) => void,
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
