// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GalleryApiError } from "@/lib/galleries/client/api";
import { withRetry, uploadBlob } from "@/lib/galleries/client/uploadTransport";

describe("bounded upload retries", () => {
  it("retries transient service errors and succeeds on the third attempt", async () => {
    const run = vi
      .fn()
      .mockRejectedValueOnce(new GalleryApiError("busy", 503))
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValue("done");
    const wait = vi.fn().mockResolvedValue(undefined);
    await expect(withRetry(run, wait)).resolves.toBe("done");
    expect(run).toHaveBeenCalledTimes(3);
    expect(wait.mock.calls).toEqual([[750], [1500]]);
  });
  it("stops after three failed attempts", async () => {
    const run = vi.fn().mockRejectedValue(new GalleryApiError("busy", 503));
    await expect(withRetry(run, async () => {})).rejects.toThrow("busy");
    expect(run).toHaveBeenCalledTimes(3);
  });
  it.each([400, 401, 403, 409, 413])(
    "does not retry a %s response",
    async (status) => {
      const run = vi
        .fn()
        .mockRejectedValue(new GalleryApiError("not retryable", status));
      await expect(withRetry(run, async () => {})).rejects.toThrow(
        "not retryable",
      );
      expect(run).toHaveBeenCalledTimes(1);
    },
  );
  it("does not retry cancellation", async () => {
    const run = vi
      .fn()
      .mockRejectedValue(new DOMException("Canceled", "AbortError"));
    await expect(withRetry(run, async () => {})).rejects.toThrow("Canceled");
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("direct upload transport", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("sends only supplied headers and reports uploaded bytes", async () => {
    const headers: Record<string, string> = {};
    let sent: Blob | undefined;
    const progress = vi.fn();
    class Request {
      upload: { onprogress?: (event: { loaded: number }) => void } = {};
      status = 200;
      timeout = 0;
      onload?: () => void;
      open = vi.fn();
      setRequestHeader = (key: string, value: string) => {
        headers[key] = value;
      };
      send = (blob: Blob) => {
        sent = blob;
        this.upload.onprogress?.({ loaded: blob.size });
        this.onload?.();
      };
    }
    vi.stubGlobal("XMLHttpRequest", Request);
    const blob = new Blob(["photo"]);
    await uploadBlob(
      "https://storage.test",
      blob,
      { "Content-Type": "image/jpeg", "If-None-Match": "*" },
      new AbortController().signal,
      progress,
    );
    expect(headers).toEqual({
      "Content-Type": "image/jpeg",
      "If-None-Match": "*",
    });
    expect(sent).toBe(blob);
    expect(progress).toHaveBeenCalledWith(5);
  });
  it("rejects an already canceled upload without sending bytes", async () => {
    const signal = new AbortController();
    signal.abort();
    await expect(
      uploadBlob("/upload", new Blob(["x"]), {}, signal.signal, () => {}),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("persistent upload queue", () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.doUnmock("@/lib/galleries/client/uploadTransport");
    vi.doUnmock("@/lib/galleries/client/api");
  });
  it("bounds checksum work by concurrency, preserves stable snapshots, and restores metadata for reselect", async () => {
    const hashing = vi.fn(() => new Promise<string>(() => {}));
    vi.doMock("@/lib/galleries/client/uploadTransport", () => ({
      fileChecksum: hashing,
      uploadBlob: vi.fn(),
      withRetry: (operation: () => unknown) => operation(),
    }));
    const { uploadStore } = await import("@/lib/galleries/client/uploadStore");
    uploadStore.initialize();
    uploadStore.setAuthenticated(true);
    uploadStore.setConcurrency(2);
    uploadStore.enqueue(
      "gallery",
      Array.from(
        { length: 1000 },
        (_, i) =>
          new File(["x"], `photo-${i}.jpg`, {
            type: "image/jpeg",
            lastModified: i,
          }),
      ),
    );
    await vi.advanceTimersByTimeAsync(0);
    // Hash/decode work is serialized even when transfers run concurrently.
    expect(hashing).toHaveBeenCalledTimes(1);
    expect(
      uploadStore.getSnapshot().filter((row) => row.state === "queued"),
    ).toHaveLength(998);
    expect(uploadStore.getSnapshot()).toBe(uploadStore.getSnapshot());
    const saved = JSON.parse(localStorage.getItem("draft_gallery_uploads")!);
    expect(saved).toHaveLength(1000);
    expect(
      saved.every((row: Record<string, unknown>) => !("file" in row)),
    ).toBe(true);
    vi.resetModules();
    const restored = await import("@/lib/galleries/client/uploadStore");
    restored.uploadStore.initialize();
    uploadStore.setAuthenticated(true);
    expect(
      restored.uploadStore
        .getSnapshot()
        .every((row) => row.state === "reselect"),
    ).toBe(true);
  });
  it("skips confirmed multipart parts and uploads exact remaining slices", async () => {
    const put = vi.fn().mockResolvedValue(undefined);
    const api = vi
      .fn()
      .mockImplementation((path: string, body: { action?: string }) => {
        if (path.endsWith("/photos"))
          return Promise.resolve({
            photo_id: "photo",
            status: "uploading",
            mode: "multipart",
            part_size: 4,
            parts: [{ partNumber: 1, bytes: 4 }],
          });
        if (body.action === "sign_part")
          return Promise.resolve({ upload_url: "/part" });
        return Promise.resolve({ status: "processing" });
      });
    vi.doMock("@/lib/galleries/client/uploadTransport", () => ({
      fileChecksum: vi.fn().mockResolvedValue("a".repeat(64)),
      uploadBlob: put,
      withRetry: (operation: () => unknown) => operation(),
    }));
    vi.doMock("@/lib/galleries/client/api", () => ({
      galleryApi: api,
      errorMessage: (error: Error) => error.message,
      GalleryApiError: class extends Error {},
    }));
    const { uploadStore } = await import("@/lib/galleries/client/uploadStore");
    uploadStore.initialize();
    uploadStore.setAuthenticated(true);
    uploadStore.enqueue("gallery", [
      new File(["1234567890"], "a.jpg", { type: "image/jpeg" }),
    ]);
    await vi.advanceTimersByTimeAsync(0);
    expect(put.mock.calls.map((call) => call[1].size)).toEqual([4, 2]);
    expect(
      api.mock.calls
        .filter((call) => call[1]?.action === "sign_part")
        .map((call) => call[1].part_number),
    ).toEqual([2, 3]);
    expect(uploadStore.getSnapshot()[0].state).toBe("processing");
  });
  it("keeps the replacement upload cancelable when the previous checksum finishes late", async () => {
    let finishFirstHash!: (hash: string) => void;
    const hashing = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            finishFirstHash = resolve;
          }),
      )
      .mockResolvedValue("a".repeat(64));
    const requests: Request[] = [];
    class Request {
      upload = {};
      timeout = 0;
      onabort?: () => void;
      aborted = false;
      open() {}
      setRequestHeader() {}
      send() {
        requests.push(this);
      }
      abort() {
        this.aborted = true;
        this.onabort?.();
      }
    }
    vi.stubGlobal("XMLHttpRequest", Request);
    const api = vi
      .fn()
      .mockImplementation((path: string) =>
        Promise.resolve(
          path.endsWith("/photos")
            ? {
                photo_id: "photo",
                status: "uploading",
                mode: "single",
                upload_url: "/upload",
                headers: {},
              }
            : { status: "failed" },
        ),
      );
    vi.doMock("@/lib/galleries/client/uploadTransport", () => ({
      fileChecksum: hashing,
      uploadBlob,
      withRetry: (operation: () => unknown) => operation(),
    }));
    vi.doMock("@/lib/galleries/client/api", () => ({
      galleryApi: api,
      errorMessage: (error: Error) => error.message,
      GalleryApiError: class extends Error {},
    }));
    const { uploadStore } = await import("@/lib/galleries/client/uploadStore");
    uploadStore.initialize();
    uploadStore.setAuthenticated(true);
    uploadStore.setConcurrency(2);
    const file = new File(["photo"], "a.jpg", {
      type: "image/jpeg",
      lastModified: 1,
    });
    uploadStore.enqueue("gallery", [file]);
    await vi.advanceTimersByTimeAsync(0);
    const id = uploadStore.getSnapshot()[0].id;
    await uploadStore.cancel(id);
    uploadStore.enqueue("gallery", [file]);
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toHaveLength(0);
    finishFirstHash("a".repeat(64));
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toHaveLength(1);
    await uploadStore.cancel(id);
    await vi.advanceTimersByTimeAsync(0);
    expect(requests[0].aborted).toBe(true);
    expect(uploadStore.getSnapshot()[0].state).toBe("canceled");
    expect(api.mock.calls.some((call) => call[1]?.action === "complete")).toBe(
      false,
    );
    vi.unstubAllGlobals();
  });
});
