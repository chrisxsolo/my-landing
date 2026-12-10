/** Server-configured storage origins only; no wildcard and no credentials. */
export function galleryStorageOrigin(dev: boolean): string {
  if (process.env.GALLERY_STORAGE_DRIVER === "local" && dev) {
    const url = new URL(process.env.GALLERY_LOCAL_URL ?? "http://127.0.0.1:7331");
    if (url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) return url.origin;
    throw new Error("Local gallery storage must use a loopback HTTP origin.");
  }
  if (process.env.GALLERY_STORAGE_DRIVER === "r2" && process.env.GALLERY_R2_ENDPOINT) {
    const url = new URL(process.env.GALLERY_R2_ENDPOINT);
    if (url.protocol !== "https:" || url.username || url.password) throw new Error("Gallery R2 endpoint must be an HTTPS origin without credentials.");
    return url.origin;
  }
  return "";
}
