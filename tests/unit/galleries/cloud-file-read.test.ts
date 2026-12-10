// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fileChecksum } from "@/lib/galleries/client/uploadTransport";
import { serializedImageTask } from "@/lib/galleries/client/imagePreparation";

const readers: Reader[] = [];
class Reader {
  readyState = 0;
  result: ArrayBuffer | null = null;
  onload?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  onprogress?: (event: { loaded: number }) => void;
  abort = vi.fn(() => { this.readyState = 2; this.onabort?.(); });
  readAsArrayBuffer(file: File) {
    this.readyState = 1;
    readers.push(this);
    if (file.name === "local.jpg") {
      this.result = new TextEncoder().encode("local photograph").buffer;
      this.readyState = 2;
      queueMicrotask(() => this.onload?.());
    }
  }
}
function cloudFile() {
  const file = new File(["cloud placeholder"], "cloud.jpg");
  Object.defineProperty(file, "arrayBuffer", { value: () => new Promise(() => {}) });
  return file;
}
beforeEach(() => { readers.length = 0; vi.useFakeTimers(); vi.stubGlobal("FileReader", Reader); vi.stubGlobal("crypto", webcrypto); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
it("cancels a pending cloud file read instead of leaving it running", async () => {
  const controller = new AbortController();
  let outcome: unknown;
  void fileChecksum(cloudFile(), controller.signal).catch(error => { outcome = error; });
  controller.abort();
  await vi.advanceTimersByTimeAsync(0);
  expect(outcome).toMatchObject({ name: "AbortError" });
  expect(readers[0].abort).toHaveBeenCalledOnce();
});
it("times out a cloud file with no read progress and explains offline recovery", async () => {
  let outcome: unknown;
  void fileChecksum(cloudFile()).catch(error => { outcome = error; });
  await vi.advanceTimersByTimeAsync(30001);
  expect(outcome).toBeInstanceOf(Error);
  expect((outcome as Error).message).toContain("download it to this computer");
  expect(readers[0].abort).toHaveBeenCalledOnce();
});
it("allows the next gallery to read a local photo immediately after cancellation", async () => {
  const controller = new AbortController();
  const first = serializedImageTask(() => fileChecksum(cloudFile(), controller.signal));
  void first.catch(() => undefined);
  await vi.advanceTimersByTimeAsync(0);
  controller.abort();
  await vi.advanceTimersByTimeAsync(0);
  const next = serializedImageTask(() => fileChecksum(new File(["local photograph"], "local.jpg")));
  await vi.advanceTimersByTimeAsync(0);
  expect(readers).toHaveLength(2);
  vi.useRealTimers();
  await expect(next).resolves.toMatch(/^[a-f0-9]{64}$/);
});
it("keeps reading while bytes progress, then stops if progress stalls", async () => {
  let outcome: unknown;
  void fileChecksum(cloudFile()).catch(error => { outcome = error; });
  await vi.advanceTimersByTimeAsync(20000);
  readers[0].onprogress?.({ loaded: 5 });
  await vi.advanceTimersByTimeAsync(20000);
  expect(outcome).toBeUndefined();
  readers[0].onprogress?.({ loaded: 5 });
  await vi.advanceTimersByTimeAsync(10001);
  expect(outcome).toBeInstanceOf(Error);
});
it("does not start a canceled read", async () => {
  const controller = new AbortController(); controller.abort();
  await expect(fileChecksum(cloudFile(), controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(readers).toHaveLength(0);
});
