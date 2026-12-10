import { it, expect } from "vitest";
import { db, anon, request, origin, adminCookie } from "./support";
import { fixture, change } from "./proofingSupport";
it("keeps owner credentials isolated from gallery access, email, and other galleries", async () => {
  const f = await fixture();
  expect((await request(f.base, "GET", undefined, "")).data.lists).toEqual([]);
  expect(
    (await request(f.base, "GET", undefined, f.cookie)).data.lists,
  ).toHaveLength(1);
  const other = await request(
    f.base,
    "POST",
    { name: "Other", email: "same@example.invalid" },
    "",
  );
  const cookie = other.response.headers.get("set-cookie")!.split(";")[0];
  expect(
    (await change(f, "rename", { name: "Hijacked" }, 0, cookie)).response
      .status,
  ).toBe(404);
  const second = await fixture();
  expect(
    (
      await request(
        `${second.base}/${f.list.id}`,
        "PATCH",
        { action: "submit", expected_revision: 0 },
        second.cookie,
      )
    ).response.status,
  ).toBe(404);
  expect(
    (await change(f, "set_photo", { photo_id: second.photos[0].id })).response
      .status,
  ).toBe(404);
  expect(
    (await request(f.base, "GET", undefined, f.cookie)).data.lists[0],
  ).not.toHaveProperty("owner_hash");
  await db
    .from("client_galleries")
    .update({ privacy: "client_only" })
    .eq("id", f.gallery.id);
  expect(
    (await request(f.base, "GET", undefined, f.cookie)).response.status,
  ).toBe(401);
  expect(
    (await anon.from("gallery_favorite_lists").select("*")).error,
  ).not.toBeNull();
  expect(
    (
      await anon.rpc("gallery_favorite_create", {
        p_gallery: f.gallery.id,
        p_owner: "a".repeat(64),
        p_name: "Attack",
      })
    ).error,
  ).not.toBeNull();
});
it("enforces concurrent selection caps and compare-and-swap revisions atomically", async () => {
  const f = await fixture({ selection_limit: 1 });
  const results = await Promise.all(
    f.photos
      .slice(0, 2)
      .map((p) => change(f, "set_photo", { photo_id: p.id }, 0)),
  );
  expect(results.map((r) => r.response.status).sort()).toEqual([200, 409]);
  expect(f.list.items).toHaveLength(1);
  const unused = f.photos.find((p) => p.id !== f.list.items[0].photo_id)!;
  expect(
    (await change(f, "set_photo", { photo_id: unused.id })).response.status,
  ).toBe(422);
  expect(
    (await request(f.base, "GET", undefined, f.cookie)).data.lists[0].items,
  ).toHaveLength(1);
});
it("enforces exact submission, notes, unavailable photos, and explicit admin locks", async () => {
  const f = await fixture({ selection_mode: "exact" });
  await change(f, "set_photo", { photo_id: f.photos[0].id });
  expect((await change(f, "submit")).response.status).toBe(422);
  await change(f, "set_note", {
    photo_id: f.photos[0].id,
    note: "Warm the shadows",
  });
  await change(f, "set_photo", { photo_id: f.photos[1].id });
  await db
    .from("gallery_photos")
    .update({ hidden: true })
    .eq("id", f.photos[1].id);
  expect((await change(f, "submit")).response.status).toBe(409);
  const hidden = (
    await request(f.base, "GET", undefined, f.cookie)
  ).data.lists[0].items.find(
    (i: { photo_id: string }) => i.photo_id === f.photos[1].id,
  );
  expect(hidden).toMatchObject({
    filename: "",
    note: "",
    preview_url: null,
    available: false,
  });
  await db
    .from("gallery_photos")
    .update({ hidden: false })
    .eq("id", f.photos[1].id);
  expect((await change(f, "submit")).data.list.status).toBe("submitted");
  expect((await change(f, "rename", { name: "Frozen" })).response.status).toBe(
    409,
  );
  const adminBase = `/api/admin/galleries/${f.gallery.id}/favorites/${f.list.id}`;
  const reviewed = await request(adminBase, "PATCH", {
    action: "reviewed",
    expected_revision: f.list.revision,
  });
  expect(reviewed.data.list.status).toBe("reviewed");
  f.list = reviewed.data.list;
  const lock = await request(adminBase, "PATCH", {
    action: "lock",
    expected_revision: f.list.revision,
  });
  f.list = lock.data.list;
  await db
    .from("client_galleries")
    .update({ proofing: { ...f.policy, allow_changes_after_submission: true } })
    .eq("id", f.gallery.id);
  expect(
    (await change(f, "rename", { name: "Still frozen" })).response.status,
  ).toBe(409);
  const reopen = await request(adminBase, "PATCH", {
    action: "reopen",
    expected_revision: f.list.revision,
  });
  f.list = reopen.data.list;
  expect(f.list).toMatchObject({
    locked: false,
    status: "draft",
    submitted_at: null,
    reviewed_at: null,
  });
  expect((await change(f, "rename", { name: "Updated" })).response.status).toBe(
    200,
  );
  await change(f, "submit");
  expect(
    (await change(f, "rename", { name: "Change allowed" })).data.list,
  ).toMatchObject({ status: "draft", submitted_at: null, reviewed_at: null });
});
it("exports names and notes, makes sets from references, and rejects closed galleries and deadlines", async () => {
  const f = await fixture();
  await change(f, "set_photo", { photo_id: f.photos[0].id });
  await change(f, "set_note", {
    photo_id: f.photos[0].id,
    note: "=unsafe formula",
  });
  const adminBase = `/api/admin/galleries/${f.gallery.id}/favorites/${f.list.id}`;
  const csv = await fetch(origin + adminBase + "/export?format=csv", {
    headers: { cookie: adminCookie },
  });
  expect(csv.status).toBe(200);
  expect(await csv.text()).toContain('"\'=unsafe formula"');
  const lightroom = await fetch(
    origin + adminBase + "/export?format=lightroom",
    { headers: { cookie: adminCookie } },
  );
  expect(await lightroom.text()).toBe("Select-0.jpg");
  expect((await fetch(origin + adminBase + "/export?format=csv")).status).toBe(
    401,
  );
  const set = await request(adminBase, "PATCH", {
    action: "create_set",
    name: "Client selections",
    expected_revision: f.list.revision,
  });
  expect(set.response.status).toBe(200);
  f.list = set.data.list;
  const refs = await db
    .from("gallery_photo_sets")
    .select("photo_id")
    .eq("set_id", set.data.set.id);
  expect(refs.data).toEqual([{ photo_id: f.photos[0].id }]);
  await db
    .from("client_galleries")
    .update({
      proofing: {
        ...f.policy,
        deadline: new Date(Date.now() - 1000).toISOString(),
      },
    })
    .eq("id", f.gallery.id);
  expect((await change(f, "submit")).response.status).toBe(409);
  await db
    .from("client_galleries")
    .update({ status: "archived" })
    .eq("id", f.gallery.id);
  expect(
    (await request(f.base, "GET", undefined, f.cookie)).response.status,
  ).toBe(404);
  expect(
    (await request(`/api/admin/galleries/${f.gallery.id}/favorites`)).response
      .status,
  ).toBe(200);
  expect(
    (
      await request(adminBase, "PATCH", {
        action: "reopen",
        expected_revision: f.list.revision,
      })
    ).response.status,
  ).toBe(409);
});
it("rechecks disabled favorites, disabled notes, expiration and deletion at mutation time", async () => {
  const f = await fixture();
  await change(f, "set_photo", { photo_id: f.photos[0].id });
  await db
    .from("client_galleries")
    .update({ proofing: { ...f.policy, notes_enabled: false } })
    .eq("id", f.gallery.id);
  expect(
    (await change(f, "set_note", { photo_id: f.photos[0].id, note: "Denied" }))
      .response.status,
  ).toBe(403);
  await db
    .from("client_galleries")
    .update({ proofing: { ...f.policy, favorites_enabled: false } })
    .eq("id", f.gallery.id);
  expect((await change(f, "rename", { name: "Denied" })).response.status).toBe(
    403,
  );
  expect(
    (await request(f.base, "POST", { name: "Disabled" }, f.cookie)).response
      .status,
  ).toBe(403);
  await db
    .from("client_galleries")
    .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
    .eq("id", f.gallery.id);
  expect((await change(f, "submit")).response.status).toBe(404);
  await db
    .from("client_galleries")
    .update({ status: "deleted", deleted_at: new Date().toISOString() })
    .eq("id", f.gallery.id);
  expect(
    (await request(f.base, "GET", undefined, f.cookie)).response.status,
  ).toBe(404);
  expect(
    (
      await request(
        `/api/admin/galleries/${f.gallery.id}/favorites/${f.list.id}`,
        "PATCH",
        { action: "reopen", expected_revision: f.list.revision },
      )
    ).response.status,
  ).toBe(409);
});
it("enforces composite gallery membership in the database and keeps owner hashes private", async () => {
  const f = await fixture(),
    second = await fixture();
  const result = await db.from("gallery_favorite_items").insert({
    gallery_id: f.gallery.id,
    list_id: f.list.id,
    photo_id: second.photos[0].id,
  });
  expect(result.error?.code).toBe("23503");
  const listMismatch = await db.from("gallery_favorite_items").insert({
    gallery_id: second.gallery.id,
    list_id: f.list.id,
    photo_id: second.photos[0].id,
  });
  expect(listMismatch.error?.code).toBe("23503");
  const admin = await request(`/api/admin/galleries/${f.gallery.id}/favorites`);
  expect(admin.data.lists[0]).not.toHaveProperty("owner_hash");
  const raw = await db
    .from("gallery_favorite_lists")
    .select("owner_hash")
    .eq("id", f.list.id)
    .single();
  expect(raw.data?.owner_hash).toMatch(/^[a-f0-9]{64}$/);
  expect(raw.data?.owner_hash).not.toBe(f.cookie.split("=")[1]);
});
