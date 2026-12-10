import { galleryApi, GalleryApiError } from "./api";
import { uploadBlob, withRetry } from "./uploadTransport";
import type { Derivative } from "../types";
interface PreparedImage {
  width: number;
  height: number;
  capture_date: string | null;
  derivatives: Record<
    Derivative,
    {
      blob: Blob;
      width: number;
      height: number;
      bytes: number;
      checksum: string;
    }
  >;
}
let prior: Promise<unknown> = Promise.resolve();
export async function serializedImageTask<T>(
  task: () => Promise<T>,
): Promise<T> {
  const pending = prior.then(task, task);
  prior = pending.catch(() => undefined);
  return pending;
}
export function prepareBrowserImage(
  file: File,
  signal: AbortSignal,
  sizes?: Record<Derivative, number>,
): Promise<PreparedImage> {
  return serializedImageTask(
    () =>
      new Promise((resolve, reject) => {
        if (signal.aborted) {
          reject(new DOMException("Canceled", "AbortError"));
          return;
        }
        const worker = new Worker(
          new URL("./prepareImage.worker.ts", import.meta.url),
        );
        const stop = () => {
          worker.terminate();
          signal.removeEventListener("abort", abort);
        };
        const abort = () => {
          stop();
          reject(new DOMException("Canceled", "AbortError"));
        };
        worker.onmessage = (
          event: MessageEvent<PreparedImage & { error?: string }>,
        ) => {
          stop();
          if (event.data.error) reject(new Error(event.data.error));
          else resolve(event.data);
        };
        worker.onerror = () => {
          stop();
          reject(
            new Error(
              "Photograph preparation stopped. Use a current desktop browser and reselect the original to retry.",
            ),
          );
        };
        signal.addEventListener("abort", abort, { once: true });
        worker.postMessage({ file, sizes });
      }),
  );
}
export async function uploadBrowserDerivatives(
  endpoint: string,
  file: File,
  signal: AbortSignal,
  sizes?: Record<Derivative, number>,
) {
  const prepared = await prepareBrowserImage(file, signal, sizes);
  const manifest = Object.fromEntries(
    Object.entries(prepared.derivatives).map(([kind, item]) => [
      kind,
      {
        width: item.width,
        height: item.height,
        bytes: item.bytes,
        checksum: item.checksum,
      },
    ]),
  );
  const result = await galleryApi<{
    attempt_id: string;
    uploads: Record<
      Derivative,
      { upload_url: string; headers: Record<string, string> }
    >;
  }>(
    endpoint + "/derivatives",
    {
      action: "begin",
      width: prepared.width,
      height: prepared.height,
      capture_date: prepared.capture_date,
      derivatives: manifest,
    },
    "POST",
    signal,
  );
  try {
    for (const kind of Object.keys(prepared.derivatives) as Derivative[]) {
      if (signal.aborted) throw new DOMException("Canceled", "AbortError");
      const item = prepared.derivatives[kind],
        upload = result.uploads[kind];
      try {
        await withRetry(() =>
          uploadBlob(
            upload.upload_url,
            item.blob,
            upload.headers,
            signal,
            () => undefined,
          ),
        );
      } catch (e) {
        if (!(e instanceof GalleryApiError && e.status === 412)) throw e;
      }
    }
    await withRetry(() =>
      galleryApi(
        endpoint + "/derivatives",
        { action: "complete", attempt_id: result.attempt_id },
        "POST",
        signal,
      ),
    );
  } catch (error) {
    try {
      await galleryApi(
        endpoint + "/derivatives",
        { action: "cancel", attempt_id: result.attempt_id },
        "POST",
        AbortSignal.timeout(10000),
      );
    } catch (cancelError) {
      console.error(
        "[galleries] Could not cancel preview preparation",
        cancelError instanceof Error ? cancelError.message : "Request failed",
      );
    }
    throw error;
  }
}
