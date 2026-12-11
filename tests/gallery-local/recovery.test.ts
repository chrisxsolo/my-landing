import { it, expect } from "vitest";
import { randomUUID, createHash } from "node:crypto";
import sharp from "sharp";
import { newGallery, upload, drain, request, db } from "./support";
import { getGalleryStorage } from "../../lib/galleries/storage";
import {
  expireGalleryArchives,
  auditGalleryObjects,
} from "../../lib/galleries/maintenance";
it("recovers an interrupted multipart upload by reselecting the same original", async () => {
  const gallery = await newGallery();
  const jpeg = await sharp({
    create: {
      width: 32,
      height: 32,
      channels: 3,
      background: { r: 100, g: 50, b: 20 },
    },
  })
    .jpeg()
    .toBuffer();
  // Padding creates a bounded 21MiB upload fixture; completion is tested without claiming photographic processing quality.
  const bytes = Buffer.concat([jpeg, Buffer.alloc(21 * 1024 * 1024)]),
    checksum = createHash("sha256").update(bytes).digest("hex");
  const input = {
    filename: "Large upload.jpg",
    mime_type: "image/jpeg",
    size_bytes: bytes.length,
    checksum,
  };
  const start = await request(
    `/api/admin/galleries/${gallery.id}/photos`,
    "POST",
    input,
  );
  expect(start.data.mode).toBe("multipart");
  const id = start.data.photo_id,
    size = start.data.part_size;
  const sign = async (n: number) =>
    (
      await request(
        `/api/admin/galleries/${gallery.id}/uploads/${id}`,
        "POST",
        { action: "sign_part", part_number: n },
      )
    ).data.upload_url;
  const first = await fetch(await sign(1), {
    method: "PUT",
    body: new Uint8Array(bytes.subarray(0, size)),
  });
  expect(first.ok).toBe(true);
  const again = await request(
    `/api/admin/galleries/${gallery.id}/photos`,
    "POST",
    input,
  );
  expect(again.data.photo_id).toBe(id);
  expect(again.data.parts).toHaveLength(1);
  expect(
    (
      await request(
        `/api/admin/galleries/${gallery.id}/uploads/${id}`,
        "POST",
        { action: "complete" },
      )
    ).response.status,
  ).toBe(409);
  for (let part = 2; part <= Math.ceil(bytes.length / size); part++) {
    const r = await fetch(await sign(part), {
      method: "PUT",
      body: new Uint8Array(bytes.subarray((part - 1) * size, part * size)),
    });
    expect(r.ok).toBe(true);
  }
  const stored = (await db.from("gallery_photos").select("original_key,upload_id").eq("id",id).single()).data!;
  const storage=getGalleryStorage();
  await storage.completeMultipart(stored.original_key,stored.upload_id,await storage.listParts(stored.original_key,stored.upload_id));
  // Simulate losing the completion request after object commit, before queueing.
  const recovered = await request(`/api/admin/galleries/${gallery.id}/photos`, "POST", input);
  expect(recovered.response.status).toBe(201);expect(recovered.data.status).toBe("processing");expect(recovered.data.photo_id).toBe(id);
  const row={original_key:stored.original_key};
  const chunks = [];
  for await (const chunk of await getGalleryStorage().get(row.original_key))
    chunks.push(chunk);
  expect(createHash("sha256").update(Buffer.concat(chunks)).digest("hex")).toBe(
    checksum,
  );
  // This padded transport fixture is not a valid processing acceptance fixture.
  await db.from("gallery_jobs").delete().eq("photo_id", id);
  await db
    .from("gallery_photos")
    .update({ status: "failed", error: "Transport-only test fixture" })
    .eq("id", id);
});
it("fences abandoned jobs and allows only the replacement lease to complete", async () => {
  const gallery = await newGallery();
  const photo = await upload(gallery.id);
  const claimed = await db.rpc("gallery_claim_job", { p_worker: "lease-a" });
  expect(claimed.error).toBeNull();
  const old = claimed.data[0];
  expect(old.photo_id).toBe(photo.id);
  await db
    .from("gallery_jobs")
    .update({ lease_until: "2000-01-01T00:00:00Z" })
    .eq("id", old.id);
  const next = await db.rpc("gallery_claim_job", { p_worker: "lease-b" });
  expect(next.data[0].id).toBe(old.id);
  expect(next.data[0].lease_token).not.toBe(old.lease_token);
  expect(
    (
      await db.rpc("gallery_finish_job", {
        p_id: old.id,
        p_token: old.lease_token,
        p_status: "failed",
        p_result: {},
        p_error: "stale",
      })
    ).data,
  ).toBe(false);
  expect(
    (
      await db.rpc("gallery_finish_job", {
        p_id: old.id,
        p_token: next.data[0].lease_token,
        p_status: "queued",
        p_result: {},
        p_error: null,
      })
    ).data,
  ).toBe(true);
  await drain();
  expect(
    (
      await db
        .from("gallery_photos")
        .select("status")
        .eq("id", photo.id)
        .single()
    ).data!.status,
  ).toBe("ready");
});
it("requires permanent confirmation and retention for legacy recoverable trash", async () => {
  const gallery = await newGallery();
  const p = await upload(gallery.id);
  await drain();
  const before = (
    await db
      .from("gallery_photos")
      .select("original_key")
      .eq("id", p.id)
      .single()
  ).data!;
  // Legacy recoverable trash from before automatic permanent cleanup.
  await db.from("client_galleries").update({ status: "deleted", deleted_at: new Date().toISOString() }).eq("id", gallery.id);
  const action = {
    action: "purge",
    confirmation: `PERMANENTLY DELETE ${gallery.title}`,
  };
  expect(
    (await request(`/api/admin/galleries/${gallery.id}`, "POST", action))
      .response.status,
  ).toBe(409);
  await db
    .from("client_galleries")
    .update({ deleted_at: "2000-01-01T00:00:00Z" })
    .eq("id", gallery.id);
  expect(
    (
      await request(`/api/admin/galleries/${gallery.id}`, "POST", {
        ...action,
        confirmation: "yes",
      })
    ).response.status,
  ).toBe(400);
  expect(
    (await request(`/api/admin/galleries/${gallery.id}`, "POST", action))
      .response.status,
  ).toBe(202);
  await drain();
  expect(
    (
      await db
        .from("client_galleries")
        .select("id")
        .eq("id", gallery.id)
        .maybeSingle()
    ).data,
  ).toBeNull();
  expect(await getGalleryStorage().head(before.original_key)).toBeNull();
  const audit = await db
    .from("gallery_activity")
    .select("details")
    .eq("event", "permanently_deleted")
    .contains("details", { gallery_id: gallery.id });
  expect(audit.data).toHaveLength(1);
});
it("cleans expired temporary ZIPs and reports orphan candidates without removing originals", async () => {
  const storage = getGalleryStorage();
  const gallery = await newGallery();
  const key = `galleries/${gallery.id}/jobs/${randomUUID()}/${randomUUID()}/part-1.zip`;
  const { Readable } = await import("node:stream");
  await storage.put(key, Readable.from("temporary"), {
    contentType: "application/zip",
  });
  const job = await db
    .from("gallery_jobs")
    .insert({
      gallery_id: gallery.id,
      kind: "zip",
      status: "ready",
      result: { parts: [{ key, filename: "test.zip", bytes: 9 }] },
      expires_at: "2000-01-01T00:00:00Z",
    });
  expect(job.error).toBeNull();
  expect(await expireGalleryArchives(db, storage)).toBeGreaterThan(0);
  expect(await storage.head(key)).toBeNull();
  const audit = await auditGalleryObjects(db, storage);
  expect(audit.objectCount).toBeGreaterThan(0);
  expect(audit.bytes).toBeGreaterThan(0);
});
it('allows a new processing attempt after a historical failed job',async()=>{
 const gallery=await newGallery();const p=await upload(gallery.id);
 const claimed=await db.rpc('gallery_claim_job',{p_worker:'failed-first'});const job=claimed.data[0];expect(job.photo_id).toBe(p.id);
 await db.rpc('gallery_finish_job',{p_id:job.id,p_token:job.lease_token,p_status:'failed',p_result:{},p_error:'simulated transient failure exhausted'});
 const retry=await request(`/api/admin/galleries/${gallery.id}/uploads/${p.id}`,'POST',{action:'complete'});expect(retry.data.status).toBe('processing');
 await drain();expect((await db.from('gallery_photos').select('status').eq('id',p.id).single()).data!.status).toBe('ready');
});
