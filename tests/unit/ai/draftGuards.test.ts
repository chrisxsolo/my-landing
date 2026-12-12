import { expect, it } from "vitest";
import { saveBatchDrafts } from "@/lib/ai/batchDrafts";

it("keeps manual edits and skips invalid drafts, replacing only unchanged AI text or empty slots", () => {
  const store = new Map([["draft_1", "edited"], ["ai_draft_1", "before"], ["draft_2", "manual"],
    ["draft_3", "unchanged"], ["ai_draft_3", "unchanged"]]);
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
  };
  const results = [1, 2, 3, 4, 5].map(id => ({
    inquiry_id: id, valid: id !== 4, draft: "new", inquiry_name: "Casey",
  }));
  expect(saveBatchDrafts(results, storage)).toEqual({ saved: 2, protected: 2, invalid: 1 });
  expect(store.get("draft_1")).toBe("edited");
  expect(store.get("ai_draft_1")).toBe("before");
  expect(store.get("draft_2")).toBe("manual");
  expect(store.get("draft_3")).toBe("new");
  expect(store.has("draft_4")).toBe(false);
  expect(store.get("ai_draft_5")).toBe("new");
});
