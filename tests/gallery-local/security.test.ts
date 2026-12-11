import { describe, it, expect, beforeAll } from "vitest";
import {
  db,
  anon,
  newGallery,
  upload,
  drain,
  publish,
  request,
} from "./support";
import { createHash } from "node:crypto";
let first: Awaited<ReturnType<typeof newGallery>>,
  second: typeof first,
  photo: Awaited<ReturnType<typeof upload>>;
beforeAll(async () => {
  first = await newGallery({
    privacy: "password",
    password: "private-password",
    download_pin: "123456",
  });
  second = await newGallery({ privacy: "unlisted" });
  photo = await upload(first.id);
  await upload(second.id);
  await drain();
});
describe("isolated gallery access and download integration", () => {
  it("denies anonymous table access and privileged RPC calls", async () => {
    expect(
      (await anon.from("client_galleries").select("*")).error,
    ).toBeTruthy();
    expect(
      (await anon.rpc("gallery_claim_job", { p_worker: "intruder" })).error,
    ).toBeTruthy();
  });
  it("denies admin routes and draft media without authorization", async () => {
    expect(
      (await request("/api/admin/galleries", "GET", undefined, "")).response
        .status,
    ).toBe(401);
    expect(
      (await request(`/api/galleries/${first.slug}`, "GET", undefined, ""))
        .response.status,
    ).toBe(404);
    expect(
      (
        await request(
          `/api/galleries/${first.slug}?preview=1`,
          "GET",
          undefined,
          "",
        )
      ).response.status,
    ).toBe(404);
  });
  it("requires password; rejects cross-gallery membership and photo access", async () => {
    await publish(first.id);
    await publish(second.id);
    expect(
      (await request(`/api/galleries/${first.slug}`, "GET", undefined, ""))
        .response.status,
    ).toBe(401);
    expect(
      (
        await request(
          `/api/galleries/${first.slug}/access`,
          "POST",
          { password: "wrong" },
          "",
        )
      ).response.status,
    ).toBe(403);
    const login = await request(
      `/api/galleries/${first.slug}/access`,
      "POST",
      { password: "private-password" },
      "",
    );
    expect(login.response.status).toBe(200);
    const cookie = login.response.headers.get("set-cookie")!.split(";")[0];
    expect(
      (await request(`/api/galleries/${first.slug}`, "GET", undefined, cookie))
        .response.status,
    ).toBe(200);
    expect(
      (
        await request(
          `/api/galleries/${second.slug}/photos/${photo.id}`,
          "GET",
          undefined,
          "",
        )
      ).response.status,
    ).toBe(404);
    const set = (
      await request(`/api/admin/galleries/${second.id}/sets`, "POST", {
        name: "Foreign set",
      })
    ).data.set;
    const linked = await db
      .from("gallery_photo_sets")
      .insert({ gallery_id: first.id, set_id: set.id, photo_id: photo.id });
    expect(linked.error).toBeTruthy();
  });
  it("enforces PIN and returns exact original bytes", async () => {
    const access = await request(
      `/api/galleries/${first.slug}/access`,
      "POST",
      { password: "private-password" },
      "",
    );
    const cookie = access.response.headers.get("set-cookie")!.split(";")[0];
    const path = `/api/galleries/${first.slug}/photos/${photo.id}/download`;
    expect(
      (
        await request(
          path,
          "POST",
          { resolution: "original", pin: "wrong" },
          cookie,
        )
      ).response.status,
    ).toBe(403);
    const downloaded = await request(
      path,
      "POST",
      { resolution: "original", pin: "123456" },
      cookie,
    );
    expect(downloaded.response.status).toBe(200);
    const got = Buffer.from(
      await (await fetch(downloaded.data.url)).arrayBuffer(),
    );
    expect(createHash("sha256").update(got).digest("hex")).toBe(
      createHash("sha256").update(photo.bytes).digest("hex"),
    );
  });
  it("prepares an async ZIP and requires a prior authorized download grant", async () => {
    const access = await request(
      `/api/galleries/${first.slug}/access`,
      "POST",
      { password: "private-password" },
      "",
    );
    const cookie = access.response.headers.get("set-cookie")!.split(";")[0];
    const job = await request(
      `/api/galleries/${first.slug}/downloads`,
      "POST",
      { resolution: "original", pin: "123456" },
      cookie,
    );
    expect(job.response.status).toBe(202);
    await drain();
    const url = `/api/galleries/${first.slug}/downloads/${job.data.job_id}`;
    expect((await request(url, "GET", undefined, cookie)).response.status).toBe(
      403,
    );
    const grant = job.response.headers.get("set-cookie")!.split(";")[0];
    const done = await request(url, "GET", undefined, cookie + "; " + grant);
    expect(done.response.status).toBe(200);
    expect(done.data.status).toBe("ready");
    expect(done.data.parts).toHaveLength(1);
  });
  it("revokes media access after unpublish, expiry, archive and trash; prevents restoring purged galleries", async () => {
    await request(`/api/admin/galleries/${second.id}`, "POST", {
      action: "unpublish",
    });
    expect(
      (
        await request(
          `/api/galleries/${second.slug}/photos`,
          "GET",
          undefined,
          "",
        )
      ).response.status,
    ).toBe(404);
    await publish(second.id);
    await request(`/api/admin/galleries/${second.id}`, "PATCH", {
      expires_at: "2000-01-01T00:00:00Z",
    });
    expect(
      (await request(`/api/galleries/${second.slug}`, "GET", undefined, ""))
        .response.status,
    ).toBe(404);
    await request(`/api/admin/galleries/${second.id}`, "PATCH", {
      expires_at: null,
    });
    await request(`/api/admin/galleries/${second.id}`, "POST", {
      action: "archive",
      confirmation: second.title,
    });
    expect(
      (await request(`/api/galleries/${second.slug}`, "GET", undefined, ""))
        .response.status,
    ).toBe(404);
    await request(`/api/admin/galleries/${second.id}`, "POST", {
      action: "delete",
      confirmation: second.title,
    });
    const restored = await request(
      `/api/admin/galleries/${second.id}`,
      "POST",
      { action: "restore" },
    );
    expect(restored.response.status).toBe(409);
  });
  it("uses the practice identity without linking real client records or metrics", async () => {
    const practice = await newGallery({
      is_practice: true,
      client_name: "Someone else",
      client_email: "wrong@example.invalid",
    });
    expect(practice.client_name).toBe("Practice Client — Chris");
    expect(practice.client_email).toBe("practice@example.invalid");
    expect(practice.inquiry_id).toBeNull();
    const modify = await request(
      `/api/admin/galleries/${practice.id}`,
      "PATCH",
      { client_email: "real@example.invalid" },
    );
    expect(modify.response.status).toBe(403);
    const normal = (await request("/api/admin/galleries")).data;
    expect(
      normal.galleries.every((g: { is_practice: boolean }) => !g.is_practice),
    ).toBe(true);
  });
});
it('an unrelated stale settings save cannot revert a password or PIN rotation',async()=>{
 const {requireGallery}=await import('../../lib/galleries/store');const {updateGallery}=await import('../../lib/galleries/manage');const {verifySecret}=await import('../../lib/galleries/security');
 const gallery=await newGallery({privacy:'password',password:'old-password',download_pin:'old-pin'});const stale=await requireGallery(db,gallery.id);
 await request(`/api/admin/galleries/${gallery.id}`,'PATCH',{password:'new-password',download_pin:'new-pin'});
 await updateGallery(db,stale,{title:'Renamed after rotation'});
 const saved=await requireGallery(db,gallery.id);expect(await verifySecret('new-password',saved.password_hash)).toBe(true);expect(await verifySecret('new-pin',saved.download_pin_hash)).toBe(true);
});
