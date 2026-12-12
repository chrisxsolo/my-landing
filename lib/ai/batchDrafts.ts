export type DraftResult = { inquiry_id: number; inquiry_name: string; draft: string; valid: boolean };

export function saveBatchDrafts(results: DraftResult[], storage: Pick<Storage, "getItem" | "setItem">) {
  const counts = { saved: 0, protected: 0, invalid: 0 };
  for (const result of results) {
    const key = "draft_" + result.inquiry_id;
    const baseline = "ai_" + key;
    const current = storage.getItem(key);
    if (!result.valid || !result.draft.trim()) {
      counts.invalid++;
    } else if (current?.trim() && current !== storage.getItem(baseline)) {
      counts.protected++;
    } else {
      storage.setItem(key, result.draft);
      storage.setItem(baseline, result.draft);
      counts.saved++;
    }
  }
  return counts;
}
