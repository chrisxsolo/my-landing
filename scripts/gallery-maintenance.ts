import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
import { createSupabaseServerClient } from "../lib/supabaseServer";
import { getGalleryStorage } from "../lib/galleries/storage";
import {
  auditGalleryObjects,
  expireGalleryArchives,
} from "../lib/galleries/maintenance";
if (!process.env.SUPABASE_SERVICE_ROLE_KEY)
  throw new Error("Server database credentials are required.");
async function main() {
  const db = createSupabaseServerClient();
  const storage = getGalleryStorage();
  if (process.argv.includes("--expire-zips"))
    console.log({
      removedTemporaryArchives: await expireGalleryArchives(db, storage),
    });
  else
    console.log(
      JSON.stringify(await auditGalleryObjects(db, storage), null, 2),
    );
}
main().catch(() => {
  console.error("[gallery maintenance] Inventory or cleanup failed. Check database and storage access.");
  process.exitCode = 1;
});
