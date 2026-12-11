export function galleryStorageDashboard(env: Record<string, string | undefined> = process.env) {
  if (env.GALLERY_STORAGE_DRIVER !== "r2") return null;
  const hostname = new URL(env.GALLERY_R2_ENDPOINT ?? "https://invalid")
    .hostname;
  const match =
    /^([a-f0-9]{32})(?:\.(eu|fedramp))?\.r2\.cloudflarestorage\.com$/i.exec(
      hostname,
    );
  const bucket = env.GALLERY_R2_BUCKET;
  if (!match || !bucket)
    return {
      provider: "Cloudflare R2",
      bucket: bucket ?? "",
      url: "https://dash.cloudflare.com/?to=/:account/r2/overview",
    };
  return {
    provider: "Cloudflare R2",
    bucket,
    url: `https://dash.cloudflare.com/${match[1]}/r2/${match[2] ?? "default"}/buckets/${encodeURIComponent(bucket)}`,
  };
}
