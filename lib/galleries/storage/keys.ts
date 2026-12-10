import type { Derivative } from "../types";
const UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
function id(value: string) {
  if (!UUID.test(value)) throw new Error("Invalid storage identifier");
  return value.toLowerCase();
}
export function assertKey(key: string) {
  if (
    !/^galleries\/[a-f0-9/-]+(?:\/[^/]+)*$/.test(key) ||
    key.includes("..") ||
    key.includes("\\") ||
    key.startsWith("/") ||
    key.length > 500
  )
    throw new Error("Invalid storage key");
  return key;
}
export function originalKey(gallery: string, photo: string, mimeType?: string) {
  const ext = mimeType
    ? (
        {
          "image/jpeg": ".jpg",
          "image/png": ".png",
          "image/webp": ".webp",
        } as Record<string, string>
      )[mimeType]
    : "";
  if (ext === undefined) throw new Error("Unsupported image MIME type");
  return `galleries/${id(gallery)}/photos/${id(photo)}/original${ext}`;
}
export function derivativeKey(
  gallery: string,
  photo: string,
  version: number,
  kind: Derivative,
  attempt?: string,
) {
  if (!Number.isSafeInteger(version) || version < 1)
    throw new Error("Invalid photo version");
  if (!["fullscreen", "preview", "thumbnail", "web"].includes(kind))
    throw new Error("Invalid derivative");
  return `galleries/${id(gallery)}/photos/${id(photo)}/v${version}/${attempt ? `${id(attempt)}/` : ""}${kind}.${kind === "web" ? "jpg" : "webp"}`;
}
export function zipKey(
  gallery: string,
  job: string,
  lease: string,
  part: number,
) {
  if (!Number.isSafeInteger(part) || part < 1)
    throw new Error("Invalid ZIP part");
  return `galleries/${id(gallery)}/jobs/${id(job)}/${id(lease)}/part-${part}.zip`;
}
export function safeDownloadFilename(name: string) {
  return (
    name
      .split(/[\\/]/)
      .pop()!
      .replace(/[\x00-\x1f\x7f"<>:|?*]/g, "_")
      .slice(0, 180)
      .replace(/^\.+$/, "") || "photo"
  );
}
export function contentDisposition(name: string) {
  return `attachment; filename*=UTF-8''${encodeURIComponent(safeDownloadFilename(name)).replace(/'/g, "%27")}`;
}
