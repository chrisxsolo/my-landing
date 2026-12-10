import { expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import { createHash } from "node:crypto";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LocalGalleryStorage } from "@/lib/galleries/storage/local";
import { originalKey } from "@/lib/galleries/storage/keys";
import { runGalleryJob } from "@/lib/galleries/workers/runner";
import type { GalleryJob } from "@/lib/galleries/types";
const gallery = "11111111-1111-4111-8111-111111111111",
  photo = "22222222-2222-4222-8222-222222222222";
const job = {
  id: "33333333-3333-4333-8333-333333333333",
  gallery_id: gallery,
  photo_id: photo,
  kind: "process",
  attempts: 1,
  lease_token: "44444444-4444-4444-8444-444444444444",
  payload: {},
} as GalleryJob;
it("publishes four derivative references only through fenced completion", async () => {
  const dir = await mkdtemp(`${tmpdir()}/worker-test-`);
  try {
    const s = new LocalGalleryStorage({
      root: dir,
      secret: "test-local-secret",
      baseUrl: "http://localhost:7331",
    });
    const bytes = await sharp({
      create: { width: 20, height: 10, channels: 3, background: "red" },
    })
      .jpeg()
      .toBuffer();
    const key = originalKey(gallery, photo, "image/jpeg");
    await s.put(key, Readable.from(bytes), { contentType: "image/jpeg" });
    const record = {
      id: photo,
      gallery_id: gallery,
      status: "processing",
      original_key: key,
      mime_type: "image/jpeg",
      size_bytes: bytes.length,
      checksum: createHash("sha256").update(bytes).digest("hex"),
      version: 1,
    };
    const query = {
      select: () => query,
      eq: () => query,
      single: async () => ({ data: record, error: null }),
    };
    const rpc = vi.fn(async () => ({ data: true, error: null }));
    const db = { from: () => query, rpc } as unknown as SupabaseClient;
    await runGalleryJob(db, s, job);
    const finished = rpc.mock.calls.find(
      (c) => (c as unknown[])[0] === "gallery_finish_job",
    ) as unknown as [
      string,
      {
        p_token: string;
        p_status: string;
        p_result: { photo: { derivatives: object } };
      },
    ];
    expect(finished[1].p_token).toBe(job.lease_token);
    expect(finished[1].p_status).toBe("ready");
    expect(Object.keys(finished[1].p_result.photo.derivatives)).toHaveLength(4);
    expect((await s.head(key))?.bytes).toBe(bytes.length);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
it("marks permanent invalid images failed without retrying or replacing originals", async () => {
  const dir = await mkdtemp(`${tmpdir()}/worker-test-`);
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const s = new LocalGalleryStorage({
      root: dir,
      secret: "test-local-secret",
      baseUrl: "http://localhost:7331",
    });
    const key = originalKey(gallery, photo);
    await s.put(key, Readable.from("fake"), { contentType: "image/jpeg" });
    const record = {
      id: photo,
      gallery_id: gallery,
      status: "processing",
      original_key: key,
      mime_type: "image/jpeg",
      size_bytes: 4,
      checksum: "",
      version: 1,
    };
    const query = {
      select: () => query,
      eq: () => query,
      single: async () => ({ data: record, error: null }),
    };
    const rpc = vi.fn(async () => ({ data: true, error: null }));
    await runGalleryJob(
      { from: () => query, rpc } as unknown as SupabaseClient,
      s,
      job,
    );
    const finish = rpc.mock.calls.find(
      (c) => (c as unknown[])[0] === "gallery_finish_job",
    ) as unknown as [string, { p_status: string }];
    expect(finish[1].p_status).toBe("failed");
    expect(await s.head(key)).not.toBeNull();
  } finally {
    log.mockRestore();
    await rm(dir, { recursive: true, force: true });
  }
});
