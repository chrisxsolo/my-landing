import { config } from "dotenv";
config({ path: ".env.local" });
import { hostname } from "node:os";
import { randomUUID } from "node:crypto";
import { createSupabaseServerClient } from "../lib/supabaseServer";
import { getGalleryStorage } from "../lib/galleries/storage";
import {
  claimGalleryJob,
  runGalleryJob,
} from "../lib/galleries/workers/runner";
import sharp from "sharp";
import { expireGalleryArchives } from "../lib/galleries/maintenance";
if (!process.env.SUPABASE_SERVICE_ROLE_KEY)
  throw new Error(
    "Gallery worker requires server-only SUPABASE_SERVICE_ROLE_KEY",
  );
if (process.env.VERCEL)
  throw new Error(
    "Run gallery worker on a persistent worker host, outside Vercel request handlers",
  );
sharp.cache({ memory: 64, files: 0, items: 20 });
sharp.concurrency(2);
const db = createSupabaseServerClient();
const storage = getGalleryStorage();
const worker = `${hostname()}-${randomUUID()}`;
const maxZipBytes = Number(process.env.GALLERY_ZIP_PART_BYTES ?? 2 * 1024 ** 3);
if (!Number.isSafeInteger(maxZipBytes) || maxZipBytes < 1024 * 1024)
  throw new Error("Invalid ZIP part byte limit");
let stopping = false;
let lastCleanup = 0;
process.on("SIGTERM", () => {
  stopping = true;
});
process.on("SIGINT", () => {
  stopping = true;
});
async function main() {
  while (!stopping) {
    try {
      if (Date.now() - lastCleanup > 15 * 60_000) {
        await expireGalleryArchives(db, storage);
        lastCleanup = Date.now();
      }
      const job = await claimGalleryJob(db, worker);
      if (job) await runGalleryJob(db, storage, job, maxZipBytes);
      else await new Promise((r) => setTimeout(r, 2000));
    } catch (e) {
      console.error("[gallery worker] Poll failed", e);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}
void main().catch((e) => {
  console.error("[gallery worker] Fatal error", e);
  process.exitCode = 1;
});
