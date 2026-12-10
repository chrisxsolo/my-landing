import { GalleryApiError } from "./api";
import { readUploadFile } from "./readUploadFile";
export async function withRetry<T>(
  operation: () => Promise<T>,
  wait = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms)),
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      const retryable =
        error instanceof TypeError ||
        (error instanceof GalleryApiError &&
          (error.status === 0 ||
            error.status === 408 ||
            error.status === 429 ||
            error.status >= 500));
      if (!retryable || attempt >= 2) throw error;
      await wait(750 * 2 ** attempt);
    }
  }
}
export function uploadBlob(
  url: string,
  blob: Blob,
  headers: Record<string, string>,
  signal: AbortSignal,
  progress: (bytes: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Upload canceled", "AbortError"));
      return;
    }
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const finish = (error?: Error) => {
      signal.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve();
    };
    xhr.open("PUT", url);
    xhr.timeout = 120_000;
    Object.entries(headers).forEach(([key, value]) =>
      xhr.setRequestHeader(key, value),
    );
    xhr.upload.onprogress = (event) => progress(event.loaded);
    xhr.onload = () =>
      finish(
        xhr.status >= 200 && xhr.status < 300
          ? undefined
          : new GalleryApiError(`Upload failed (${xhr.status}).`, xhr.status),
      );
    xhr.onerror = () =>
      finish(
        new GalleryApiError("Connection interrupted. Retrying upload…", 0),
      );
    xhr.ontimeout = () => finish(new GalleryApiError("Upload timed out.", 408));
    xhr.onabort = () =>
      finish(new DOMException("Upload canceled", "AbortError"));
    signal.addEventListener("abort", abort);
    xhr.send(blob);
  });
}
export async function fileChecksum(file: File, signal?: AbortSignal) {
  const bytes = await readUploadFile(file, signal);
  if (signal?.aborted) throw new DOMException("Upload canceled", "AbortError");
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
