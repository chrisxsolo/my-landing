// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { expect, it, vi, afterEach } from "vitest";
import { useAutosave, AUTOSAVE_DEBOUNCE_MS } from "@/app/admin/content-engine/[id]/useAutosave";
import { engineApi } from "@/app/admin/content-engine/engineApi";

vi.mock("@/app/admin/content-engine/engineApi", () => ({
  engineApi: { autosaveItem: vi.fn() },
  EngineApiError: class extends Error {},
}));
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

it("saves the newest edit when a slow request outlasts the next debounce", async () => {
  vi.useFakeTimers();
  const pending = Promise.withResolvers<{ payloadRevision: number }>();
  const save = vi.mocked(engineApi.autosaveItem);
  save
    .mockImplementationOnce(() => pending.promise as ReturnType<typeof save>)
    .mockResolvedValueOnce({ payloadRevision: 3 } as Awaited<ReturnType<typeof save>>);
  const { result } = renderHook(() => useAutosave("story", {}, 1));
  const tick = () =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS);
    });
  act(() => result.current.edit({ body: "early" }));
  await tick();
  act(() => result.current.edit({ body: "latest" }));
  await tick();
  await act(async () => pending.resolve({ payloadRevision: 2 }));
  await tick();
  expect(save).toHaveBeenLastCalledWith("story", { body: "latest" }, 2);
  expect(result.current.state.status).toBe("saved");
  expect(localStorage.getItem("draft_story")).toBeNull();
});

it("keeps an unresolved cross-tab conflict locked on additional edits", async () => {
  const { autosaveReducer, initialAutosaveState } = await import("@/app/admin/content-engine/[id]/autosaveCore");
  const conflict = autosaveReducer(initialAutosaveState(3), {
    type: "conflict",
    server: { payload: {}, payload_revision: 5, status: "draft" },
  });
  expect(autosaveReducer(conflict, { type: "edited" }).status).toBe("conflict");
});
