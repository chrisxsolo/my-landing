import { afterEach, expect, it, vi } from "vitest";
import { browserSessionLock } from "@/lib/browserSessionLock";

afterEach(() => vi.unstubAllGlobals());

it("reports a busy refresh lock to Supabase without rejecting the Web Locks callback", async () => {
  const run = vi.fn();
  let returned = false;
  const request = vi.fn(async (_name, _options, callback) => {
    const result = await callback(null);
    returned = true;
    return result;
  });
  vi.stubGlobal("navigator", { locks: { request } });
  await expect(browserSessionLock("session", 0, run)).rejects.toMatchObject({ isAcquireTimeout: true });
  expect(returned).toBe(true);
  expect(request).toHaveBeenCalledWith("session", { mode: "exclusive", ifAvailable: true }, expect.any(Function));
  expect(run).not.toHaveBeenCalled();
});
it("holds the exclusive lock for the entire refresh and preserves its result", async () => {
  let held = false;
  vi.stubGlobal("navigator", { locks: { request: async (_name: string, _options: unknown, callback: (lock: object) => Promise<unknown>) => {
    held = true;
    try { return await callback({}); } finally { held = false; }
  } } });
  expect(await browserSessionLock("session", 0, async () => {
    await Promise.resolve();
    expect(held).toBe(true);
    return 42;
  })).toBe(42);
  expect(held).toBe(false);
});
