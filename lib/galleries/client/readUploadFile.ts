const READ_IDLE_TIMEOUT_MS = 30_000;
const OFFLINE_MESSAGE = "This file is taking too long to read. If it is in Dropbox or iCloud, download it to this computer first, then reselect it.";

export function readUploadFile(file: File, signal?: AbortSignal): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    let timer: ReturnType<typeof setTimeout>;
    let loaded = 0;
    const finish = (error?: Error) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      reader.onload = reader.onerror = reader.onabort = reader.onprogress = null;
      if (reader.readyState === 1) reader.abort();
      if (error) reject(error);
      else resolve(reader.result as ArrayBuffer);
    };
    const abort = () => finish(new DOMException("Upload canceled", "AbortError"));
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => finish(new Error(OFFLINE_MESSAGE)), READ_IDLE_TIMEOUT_MS);
    };
    if (signal?.aborted) return abort();
    reader.onload = () => finish();
    reader.onerror = () => finish(new Error("This file could not be read. Make it available offline on this computer, then reselect it."));
    reader.onabort = abort;
    reader.onprogress = event => {
      if (event.loaded <= loaded) return;
      loaded = event.loaded;
      refresh();
    };
    signal?.addEventListener("abort", abort, { once: true });
    refresh();
    try { reader.readAsArrayBuffer(file); }
    catch (error) { finish(error instanceof Error ? error : new Error("This file could not be read.")); }
  });
}
