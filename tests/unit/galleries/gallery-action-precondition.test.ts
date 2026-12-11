import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Gallery } from "@/lib/galleries/types";
import { galleryAction } from "@/lib/galleries/manage";
const gallery = { id: "a", status: "draft", title: "Portraits", updated_at: "2026-12-10T00:01:00Z" } as Gallery;
it("rejects undo when another edit has changed the gallery", async () => {
  const db = { from: vi.fn() } as unknown as SupabaseClient;
  await expect(galleryAction(db, gallery, "restore", undefined, "2026-12-10T00:00:00Z")).rejects.toThrow("changed");
  expect(db.from).not.toHaveBeenCalled();
});
it("rejects an edit that races the undo update", async () => {
  const query = { update: vi.fn(), eq: vi.fn(), select: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) };
  query.update.mockReturnValue(query); query.eq.mockReturnValue(query); query.select.mockReturnValue(query);
  const db = { from: vi.fn().mockReturnValue(query) } as unknown as SupabaseClient;
  await expect(galleryAction(db, gallery, "restore", undefined, gallery.updated_at)).rejects.toThrow("changed");
  expect(query.eq).toHaveBeenCalledWith("updated_at", gallery.updated_at);
});
