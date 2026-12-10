export const GALLERY_TABLES = {
  galleries: "client_galleries",
  photos: "gallery_photos",
  sets: "gallery_sets",
  photoSets: "gallery_photo_sets",
  jobs: "gallery_jobs",
  activity: "gallery_activity",
  access: "gallery_access_sessions",
  limits: "gallery_rate_limits",
} as const;
export const MEDIA_TTL_SECONDS = 300;
export const GALLERY_CACHE_CONTROL = "private, no-store";
export const UPLOAD_TTL_SECONDS = 900;
export const GALLERY_PAGE_SIZE = 60;
export const DEFAULT_MAX_UPLOAD_BYTES = 250 * 1024 * 1024;
export const MULTIPART_PART_BYTES = 10 * 1024 * 1024;
export const GALLERY_COOKIE = "sx_gallery_";
export const GALLERY_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
