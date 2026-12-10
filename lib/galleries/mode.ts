import { GalleryError } from "./security";
function mode(name: string): "browser" | "worker" {
  const value = process.env[name] ?? "browser";
  if (value !== "browser" && value !== "worker")
    throw new GalleryError(`${name} must be browser or worker.`, 503);
  return value;
}
export const galleryProcessingMode = () => mode("GALLERY_PROCESSING_MODE");
export const galleryDownloadMode = () => mode("GALLERY_DOWNLOAD_MODE");
