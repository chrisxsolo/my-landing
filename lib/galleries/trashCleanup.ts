import type { SupabaseClient } from "@supabase/supabase-js";
import { GALLERY_TABLES } from "./constants";
import { checked } from "./http";
import { continueBrowserPurge } from "./browserPurge";
import { cleanupBrowserFiles } from "./browserCleanup";
import type { Gallery } from "./types";

/** Only explicitly confirmed purges are eligible; legacy recoverable trash stays intact. */
export async function drainGalleryTrash(
  db: SupabaseClient,
  id?: string,
  budgetMs = 20000,
) {
  const deadline = Date.now() + budgetMs;
  let query = db
    .from(GALLERY_TABLES.galleries)
    .select("*")
    .eq("status", "deleted")
    .not("purging_at", "is", null)
    .order("purging_at")
    .limit(20);
  if (id) query = query.eq("id", id);
  const galleries = checked(await query) as Gallery[];
  let deleted_count = 0,
    completed = 0;
  const failed: string[] = [];
  for (const gallery of galleries) {
    try {
      while (Date.now() < deadline) {
        const result = await continueBrowserPurge(db, gallery);
        deleted_count += result.deleted_count;
        if (result.status === "complete") completed++;
        if (result.status !== "purging") break;
      }
    } catch (error) {
      console.error("[gallery-trash] Cleanup failed", gallery.id, error);
      failed.push(gallery.id);
    }
    if (Date.now() >= deadline) break;
  }
  return { deleted_count, completed, failed };
}

export async function maintainGalleryStorage(db: SupabaseClient) {
  const trash = await drainGalleryTrash(db);
  const leftovers = await cleanupBrowserFiles(db);
  return {
    ...leftovers,
    deleted_count: trash.deleted_count + leftovers.deleted_count,
    trash,
  };
}
