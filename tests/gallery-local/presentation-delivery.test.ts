import { afterEach, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import {
  galleryIds,
  presetIds,
  presetsPath,
  storagePath,
  settings,
  fixture,
  readyPhoto,
  draftFor,
  draftFields,
  cleanupFixtures,
  rememberDefault,
} from "./presentation-delivery-fixtures";
import {
  adminCookie,
  anon,
  db,
  newGallery,
  origin,
  publish,
  request,
} from "./support";
import { GALLERY_TABLES as T } from "../../lib/galleries/constants";
import { DELIVERY_TABLE } from "../../lib/galleries/delivery";
import { PRESETS_TABLE } from "../../lib/galleries/presets";

afterEach(cleanupFixtures);

it("applies one default preset without copying client identity or privacy and clears absolute deadlines", async () => {
  const prior = await request(presetsPath);
  rememberDefault(
    prior.data.presets.find(
      (preset: { is_default: boolean }) => preset.is_default,
    )?.id,
  );
  const existing = await fixture();
  const saved = await request(presetsPath, "POST", {
    name: `Test default ${randomUUID()}`,
    settings,
    is_default: true,
  });
  expect(saved.response.status).toBe(200);
  presetIds.push(saved.data.preset.id);
  expect(saved.data.preset.settings.proofing.deadline).toBeNull();
  const created = await fixture({
    preset_id: saved.data.preset.id,
    client_email: "specific@example.invalid",
  });
  expect(created.design.layout).toBe("justified");
  expect(created.proofing.selection_limit).toBe(5);
  expect(created.downloads_enabled).toBe(false);
  expect(created.privacy).toBe("client_only");
  expect(created.client_email).toBe("specific@example.invalid");
  const defaulted = await newGallery();
  galleryIds.push(defaulted.id);
  expect(defaulted.design.layout).toBe("justified");
  const unchanged = await request(`/api/admin/galleries/${existing.id}`);
  expect(unchanged.data.gallery.design).toEqual(existing.design);
  const other = await request(presetsPath, "POST", {
    name: `Second ${randomUUID()}`,
    settings,
    is_default: true,
  });
  presetIds.push(other.data.preset.id);
  const all = await request(presetsPath);
  expect(
    all.data.presets
      .filter((p: { is_default: boolean }) => p.is_default)
      .map((p: { id: string }) => p.id),
  ).toEqual([other.data.preset.id]);
  expect(
    (
      await request(presetsPath, "POST", {
        name: "Private data",
        settings: { ...settings, client_email: "leak@example.invalid" },
      })
    ).response.status,
  ).toBe(400);
  expect(
    (await request(presetsPath, "GET", undefined, "")).response.status,
  ).toBe(401);
  expect((await anon.from(PRESETS_TABLE).select("*")).error).not.toBeNull();
});

it("validates design settings and exposes only safe presentation fields to clients", async () => {
  const gallery = await fixture({ privacy: "unlisted" });
  await readyPhoto(gallery.id);
  const path = `/api/admin/galleries/${gallery.id}`;
  expect(
    (
      await request(path, "PATCH", {
        design: { ...settings.design, focal_x: 101 },
      })
    ).response.status,
  ).toBe(400);
  expect(
    (
      await request(path, "PATCH", {
        design: { ...settings.design, injected_html: "<script>" },
      })
    ).response.status,
  ).toBe(400);
  expect(
    (await request(path, "PATCH", { design: settings.design })).response.status,
  ).toBe(200);
  await publish(gallery.id);
  const result = await request(
    `/api/galleries/${gallery.slug}`,
    "GET",
    undefined,
    "",
  );
  expect(result.data.gallery.design).toEqual(settings.design);
  expect(result.data.gallery).not.toHaveProperty("client_email");
  expect(result.data.gallery).not.toHaveProperty("password_hash");
  expect(result.data.gallery).not.toHaveProperty("access_version");
});

it("creates local delivery drafts, enforces compare-and-swap edits, and exports an embedded cover", async () => {
  const gallery = await fixture();
  const path = `/api/admin/galleries/${gallery.id}`;
  expect(
    (await request(`${path}/delivery`, "POST", { action: "create_draft" }))
      .response.status,
  ).toBe(409);
  const photo = await readyPhoto(gallery.id, true);
  expect(
    (await request(path, "PATCH", { cover_photo_id: photo.id })).response
      .status,
  ).toBe(200);
  await publish(gallery.id);
  const draft = await draftFor(gallery.id),
    draftPath = `${path}/delivery/${draft.id}`;
  expect(draft.gmail_state).toBe("not_created");
  expect(draft.recipient).toBe(gallery.client_email);
  const edits = await Promise.all([
    request(draftPath, "PATCH", draftFields(draft)),
    request(draftPath, "PATCH", draftFields(draft)),
  ]);
  expect(edits.map((r) => r.response.status).sort()).toEqual([200, 409]);
  const preview = await request(draftPath);
  expect(preview.data.preview.cover_included).toBe(true);
  expect(preview.data.preview.html).toContain("data:image/webp;base64,");
  expect(preview.data.preview.html).toContain("&lt;Alex&gt; &amp; family!");
  expect(preview.data.preview.stale).toBe(false);
  const eml = await fetch(origin + draftPath + "?format=eml", {
    headers: { cookie: adminCookie },
  });
  expect(eml.status).toBe(200);
  expect(eml.headers.get("cache-control")).toBe("private, no-store");
  const mime = await eml.text();
  expect(mime).toContain("Content-ID: <gallery-cover>");
  const decoded = mime
    .split("Content-Transfer-Encoding: base64\r\n\r\n")
    .slice(1)
    .map((part) => Buffer.from(part.split("\r\n--")[0], "base64").toString())
    .join("\n");
  expect(decoded).toContain('src="cid:gallery-cover"');
  expect(decoded).not.toContain("signature=");
  expect((await request(draftPath, "GET", undefined, "")).response.status).toBe(
    401,
  );
  const other = await fixture();
  expect(
    (await request(`/api/admin/galleries/${other.id}/delivery/${draft.id}`))
      .response.status,
  ).toBe(404);
  expect((await anon.from(DELIVERY_TABLE).select("*")).error).not.toBeNull();
});

it("keeps practice delivery addressed to the practice inbox", async () => {
  const gallery = await fixture({ is_practice: true });
  await readyPhoto(gallery.id);
  await publish(gallery.id);
  const draft = await draftFor(gallery.id),
    path = `/api/admin/galleries/${gallery.id}/delivery/${draft.id}`;
  expect(draft.recipient).toBe(gallery.client_email);
  expect(
    (
      await request(path, "PATCH", {
        ...draftFields(draft),
        recipient: "someone-else@example.invalid",
      })
    ).response.status,
  ).toBe(403);
  const saved = await request(path, "PATCH", {
    ...draftFields(draft),
    recipient: gallery.client_email.toUpperCase(),
  });
  expect(saved.response.status).toBe(200);
  const preview = await request(path);
  expect(preview.data.preview.html).toContain("Practice gallery");
});

it("rejects revoked invitation access and stale exports until a fresh link is saved", async () => {
  const gallery = await fixture();
  await readyPhoto(gallery.id);
  await publish(gallery.id);
  const draft = await draftFor(gallery.id),
    path = `/api/admin/galleries/${gallery.id}/delivery/${draft.id}`;
  const token = draft.access_path.split("#access=")[1];
  const opened = await request(
    `/api/galleries/${gallery.slug}/access`,
    "POST",
    { token },
    "",
  );
  expect(opened.response.status).toBe(200);
  const clientCookie = opened.response.headers.get("set-cookie")!.split(";")[0];
  expect(
    (
      await db
        .from(T.galleries)
        .update({ access_version: draft.access_version + 1 })
        .eq("id", gallery.id)
    ).error,
  ).toBeNull();
  expect(
    (
      await request(
        `/api/galleries/${gallery.slug}/access`,
        "POST",
        { token },
        "",
      )
    ).response.status,
  ).toBe(403);
  expect(
    (
      await request(
        `/api/galleries/${gallery.slug}`,
        "GET",
        undefined,
        clientCookie,
      )
    ).response.status,
  ).toBe(401);
  expect((await request(path)).data.preview.stale).toBe(true);
  expect((await request(path + "?format=eml")).response.status).toBe(409);
  const refreshed = await request(path, "POST", {
    action: "refresh_link",
    expected_revision: draft.revision,
  });
  expect(refreshed.response.status).toBe(200);
  expect(refreshed.data.draft.access_path).not.toBe(draft.access_path);
  expect((await request(path)).data.preview.stale).toBe(false);
  expect(
    (
      await request(path, "POST", {
        action: "refresh_link",
        expected_revision: draft.revision,
      })
    ).response.status,
  ).toBe(409);
  expect(
    (
      await db
        .from(DELIVERY_TABLE)
        .update({ link_expires_at: "2020-01-01T00:00:00Z" })
        .eq("id", draft.id)
    ).error,
  ).toBeNull();
  expect((await request(path + "?format=eml")).response.status).toBe(409);
});

it("deduplicates client visits and excludes admin previews from activity totals", async () => {
  const gallery = await fixture({ privacy: "unlisted" });
  await readyPhoto(gallery.id);
  await publish(gallery.id);
  const path = `/api/galleries/${gallery.slug}`;
  expect((await request(path + "?preview=1")).response.status).toBe(200);
  let report = await request(`/api/admin/galleries/${gallery.id}/activity`);
  expect(report.data.summary.visits).toBe(0);
  const first = await request(path, "GET", undefined, "");
  const cookie = first.response.headers.get("set-cookie")!.split(";")[0];
  expect(cookie).toContain(`sx_gallery_visit_${gallery.id}=`);
  await request(path, "GET", undefined, cookie);
  await request(path, "GET", undefined, cookie);
  report = await request(`/api/admin/galleries/${gallery.id}/activity`);
  expect(report.data.summary.visits).toBe(1);
  expect(report.data.summary.invitation_visits).toBe(0);
  expect(
    report.data.events.filter(
      (e: { event: string }) => e.event === "gallery_visit",
    ),
  ).toHaveLength(1);
  expect(
    (
      await request(
        `/api/admin/galleries/${gallery.id}/activity`,
        "GET",
        undefined,
        "",
      )
    ).response.status,
  ).toBe(401);
});

it("separates practice storage and includes tracked originals, every derivative and ZIP bytes", async () => {
  const real = await fixture(),
    practice = await fixture({ is_practice: true });
  const photo = await readyPhoto(real.id),
    practicePhoto = await readyPhoto(practice.id);
  const result = await db.from(T.jobs).insert({
    gallery_id: real.id,
    kind: "zip",
    status: "ready",
    result: {
      parts: [
        { key: "metadata-only.zip", filename: "gallery.zip", bytes: 350 },
      ],
    },
  });
  expect(result.error).toBeNull();
  const realReport = await request(storagePath),
    practiceReport = await request(storagePath + "?practice=true");
  expect(realReport.response.status).toBe(200);
  expect(practiceReport.response.status).toBe(200);
  expect(
    realReport.data.rows.find((r: { id: string }) => r.id === real.id).bytes,
  ).toBe(photo.bytes + 350);
  expect(
    realReport.data.rows.find((r: { id: string }) => r.id === practice.id),
  ).toBeUndefined();
  expect(
    practiceReport.data.rows.find((r: { id: string }) => r.id === practice.id)
      .bytes,
  ).toBe(practicePhoto.bytes);
  expect(
    practiceReport.data.rows.find((r: { id: string }) => r.id === real.id),
  ).toBeUndefined();
  expect(realReport.data.bytes).toBe(
    realReport.data.rows.reduce(
      (sum: number, row: { bytes: number }) => sum + row.bytes,
      0,
    ),
  );
  expect(
    (await request(storagePath, "GET", undefined, "")).response.status,
  ).toBe(401);
  expect(
    (await anon.rpc("gallery_storage_report", { p_practice: false })).error,
  ).not.toBeNull();
});

it("counts invitation visitors separately from verified identities", async () => {
  const gallery = await fixture();
  await readyPhoto(gallery.id);
  await publish(gallery.id);
  const draft = await draftFor(gallery.id);
  const token = draft.access_path.split("#access=")[1];
  const opened = await request(
    `/api/galleries/${gallery.slug}/access`,
    "POST",
    { token },
    "",
  );
  expect(opened.response.status).toBe(200);
  const clientCookie = opened.response.headers.get("set-cookie")!.split(";")[0];
  const visit = await request(
    `/api/galleries/${gallery.slug}`,
    "GET",
    undefined,
    clientCookie,
  );
  expect(visit.response.status).toBe(200);
  const report = await request(`/api/admin/galleries/${gallery.id}/activity`);
  expect(report.data.summary).toMatchObject({
    visits: 1,
    invitation_visits: 1,
    verified_visits: 0,
  });
  expect(
    report.data.events.find(
      (event: { event: string }) => event.event === "gallery_visit",
    ).details.identity,
  ).toBe("invitation");
});
