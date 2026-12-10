import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
import { createClient } from "@supabase/supabase-js";
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { getGalleryStorage } from "../../lib/galleries/storage";
import {
  claimGalleryJob,
  runGalleryJob,
} from "../../lib/galleries/workers/runner";
const dbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
if (new URL(dbUrl).hostname !== "127.0.0.1" || new URL(dbUrl).port !== "55320")
  throw Error(
    "Gallery tests require isolated loopback database API on port 55320",
  );
export const db = createClient(dbUrl, process.env.SUPABASE_SERVICE_ROLE_KEY!);
export const anon = createClient(
  dbUrl,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
);
export const origin = "http://localhost:3100";
export const adminCookie = "admin_session=local-gallery-testing-only";
export async function request(
  path: string,
  method = "GET",
  value?: unknown,
  cookie = adminCookie,
) {
  const response = await fetch(origin + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    ...(value === undefined ? {} : { body: JSON.stringify(value) }),
  });
  const data = await response.json();
  return { response, data };
}
export async function newGallery(input: Record<string, unknown> = {}) {
  const { response, data } = await request("/api/admin/galleries", "POST", {
    title: "Local gallery test",
    slug: "test-" + randomUUID(),
    client_name: "Local test",
    client_email: "local@example.invalid",
    ...input,
  });
  if (response.status !== 201) throw Error(JSON.stringify(data));
  return data.gallery;
}
export async function upload(
  galleryId: string,
  name = "Portrait.jpg",
  bytes?: Buffer,
) {
  const buffer =
    bytes ??
    (await sharp({
      create: {
        width: 480,
        height: 720,
        channels: 3,
        background: { r: 100, g: 80, b: 60 },
      },
    })
      .jpeg()
      .toBuffer());
  const { response, data } = await request(
    `/api/admin/galleries/${galleryId}/photos`,
    "POST",
    {
      filename: name,
      mime_type: "image/jpeg",
      size_bytes: buffer.length,
      checksum: createHash("sha256").update(buffer).digest("hex"),
      allow_duplicate: true,
    },
  );
  if (response.status !== 201) throw Error(JSON.stringify(data));
  const put = await fetch(data.upload_url, {
    method: "PUT",
    headers: data.headers,
    body: new Uint8Array(buffer),
  });
  if (!put.ok) throw Error(await put.text());
  const complete = await request(
    `/api/admin/galleries/${galleryId}/uploads/${data.photo_id}`,
    "POST",
    { action: "complete" },
  );
  if (!complete.response.ok) throw Error(JSON.stringify(complete.data));
  return { id: data.photo_id, bytes: buffer };
}
export async function drain() {
  for (let n = 0; n < 10000; n++) {
    const job = await claimGalleryJob(db, "local-tests");
    if (!job) return;
    await runGalleryJob(db, getGalleryStorage(), job);
  }
  throw Error("Queue did not drain");
}
export async function publish(id: string) {
  const r = await request(`/api/admin/galleries/${id}`, "POST", {
    action: "publish",
  });
  if (!r.response.ok) throw Error(JSON.stringify(r.data));
  return r.data.gallery;
}
