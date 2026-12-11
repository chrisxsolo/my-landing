import { expect, it } from "vitest";
import { fakeSupabase } from "./support/fakeSupabase";
import { loadJobsHealth } from "@/lib/contentHealth/jobs";

it("keeps old active runs visible and counts all recent failures, with only five redacted details", async () => {
  const current = new Date().toISOString();
  const old = "2020-01-01T01:00:00.000Z";
  const db = fakeSupabase({ content_engine_jobs: [
    ...Array.from({length:210}, (_, id) => ({ id, status: "succeeded", updated_at: current, finished_at: current })),
    ...Array.from({length:9}, (_, i) => ({ id: i+300, status:"failed", last_error:"private@example.invalid",
      attempts:2, finished_at:current, updated_at:current })),
    { id: 400, status:"running", lease_expires_at:old, updated_at:old },
    { id: 401, status:"queued", updated_at:old },
  ] }, { serverCap: 3 });
  const report = await loadJobsHealth(db.client);
  expect(report).toMatchObject({ queued:1, stalled:1, waitingTooLong:1, failed:9, lastSuccess:current, oldestQueued:old });
  expect(report.recentFailures).toHaveLength(5);
  expect(JSON.stringify(report)).not.toContain("private@example.invalid");
});
