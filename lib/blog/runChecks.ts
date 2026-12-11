import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { checkPublication, CHECKS } from "./verification";

export async function runJournalCheck() {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("claim_journal_check");
  if (error) throw error;
  const job = data?.[0];
  if (!job) return;
  const { data: post, error: readError } = await db
    .from("blog_posts")
    .select("*")
    .eq("id", job.post_id)
    .eq("is_unpublished", false)
    .lte("published_at", new Date().toISOString())
    .maybeSingle();
  if (readError) throw readError;
  if (!post) return;
  const result = await checkPublication(post);
  const retry = result.status !== "verified" && job.attempts < 3;
  const due = Date.now() + (retry ? job.attempts * 120000 : 7 * 86400000);
  const { error: writeError } = await db
    .from(CHECKS)
    .update({
      ...result,
      checked_at: new Date().toISOString(),
      lease: null,
      attempts: retry ? job.attempts : 0,
      due_at: new Date(due).toISOString(),
    })
    .eq("post_id", job.post_id)
    .eq("lease", job.lease);
  if (writeError) throw writeError;
}
