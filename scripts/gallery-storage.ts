import { config } from "dotenv";
config({ path: ".env.local" });
import { getGalleryStorage } from "../lib/galleries/storage";
import { LocalGalleryStorage } from "../lib/galleries/storage/local";
import { createLocalStorageServer } from "../lib/galleries/storage/server";
const storage = getGalleryStorage();
if (!(storage instanceof LocalGalleryStorage))
  throw new Error("This service requires explicit local development storage");
const port = Number(new URL(storage.baseUrl).port || 7331);
const server = createLocalStorageServer(
  storage,
  process.env.GALLERY_LOCAL_ALLOWED_ORIGIN ?? "http://localhost:3000",
);
server.listen(port, "127.0.0.1", () =>
  console.log(`Gallery development storage listening on 127.0.0.1:${port}`),
);
