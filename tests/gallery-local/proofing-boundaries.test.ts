import { expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { fixture, change } from "./proofingSupport";
import { db, request, adminCookie } from "./support";
it("admin preview cannot see or mutate browser-owned favorites", async () => {
  const f = await fixture();
  try {
    await db
      .from("client_galleries")
      .update({ privacy: "client_only" })
      .eq("id", f.gallery.id);
    const cookie = `${adminCookie}; ${f.cookie}`;
    expect(
      (await request(`${f.base}?preview=1`, "GET", undefined, cookie)).data
        .lists,
    ).toEqual([]);
    expect(
      (
        await request(
          `${f.base}?preview=1`,
          "POST",
          { name: "Preview must not write" },
          cookie,
        )
      ).response.status,
    ).toBe(403);
    expect(
      (
        await request(
          `${f.base}/${f.list.id}?preview=1`,
          "PATCH",
          { action: "rename", name: "Preview", expected_revision: 0 },
          cookie,
        )
      ).response.status,
    ).toBe(403);
    const saved = await db
      .from("gallery_favorite_lists")
      .select("name,revision")
      .eq("id", f.list.id)
      .single();
    expect(saved.data).toEqual({ name: "First", revision: 0 });
  } finally {
    await db.from("client_galleries").delete().eq("id", f.gallery.id);
  }
});
it("records actual selection changes transactionally and permits removal after lowering a limit", async () => {
  const f = await fixture();
  try {
    await change(f, "set_photo", { photo_id: f.photos[0].id });
    await change(f, "set_photo", { photo_id: f.photos[0].id });
    await change(f, "set_photo", { photo_id: f.photos[1].id });
    expect(
      (await change(f, "set_photo", { photo_id: f.photos[2].id })).response
        .status,
    ).toBe(422);
    await db
      .from("client_galleries")
      .update({ proofing: { ...f.policy, selection_limit: 1 } })
      .eq("id", f.gallery.id);
    expect(
      (await change(f, "remove_photo", { photo_id: f.photos[0].id })).response
        .status,
    ).toBe(200);
    await change(f, "remove_photo", { photo_id: f.photos[0].id });
    const events = await db
      .from("gallery_activity")
      .select("event,details")
      .eq("gallery_id", f.gallery.id)
      .in("event", ["favorite_added", "favorite_removed"]);
    expect(
      events.data?.filter((row) => row.event === "favorite_added"),
    ).toHaveLength(2);
    expect(
      events.data?.filter((row) => row.event === "favorite_removed"),
    ).toHaveLength(1);
    expect(JSON.stringify(events.data)).not.toContain("owner_hash");
  } finally {
    await db.from("client_galleries").delete().eq("id", f.gallery.id);
  }
});
it("loads and mutates 501 selections without oversized filters or signed URL amplification", async () => {
  const f = await fixture({
    selection_mode: "unlimited",
    selection_limit: null,
  });
  try {
    const photos = Array.from({ length: 501 }, (_, i) => ({
      ...f.photos[0],
      id: randomUUID(),
      original_filename: `Large-${i}.jpg`,
      original_key: `test/${randomUUID()}`,
    }));
    expect((await db.from("gallery_photos").insert(photos)).error).toBeNull();
    expect(
      (
        await db
          .from("gallery_favorite_items")
          .insert(
            photos.map((p) => ({
              gallery_id: f.gallery.id,
              list_id: f.list.id,
              photo_id: p.id,
            })),
          )
      ).error,
    ).toBeNull();
    const read = await request(f.base, "GET", undefined, f.cookie);
    expect(read.response.status).toBe(200);
    expect(read.data.lists[0].items).toHaveLength(501);
    expect(
      read.data.lists[0].items.every(
        (item: { preview_url: unknown }) => item.preview_url === null,
      ),
    ).toBe(true);
    const renamed = await change(f, "rename", { name: "Many selections" });
    expect(renamed.response.status).toBe(200);
    expect(renamed.data.list.items).toHaveLength(501);
  } finally {
    await db.from("client_galleries").delete().eq("id", f.gallery.id);
  }
});
