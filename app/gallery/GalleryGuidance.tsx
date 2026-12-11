import type { PublicGallery } from "@/lib/galleries/types";
import s from "./DownloadDialog.module.css";

type GuidanceGallery = Pick<PublicGallery, "downloads_enabled" | "original_downloads" | "web_downloads" | "expires_at">;

export function GalleryExpiration({ expiresAt }: { expiresAt?: string | null }) {
  if (!expiresAt) return null;
  const date = new Date(expiresAt);
  if (Number.isNaN(date.getTime())) return null;
  const label = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles", month: "long", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  }).format(date);
  return <p className="mt-3">Gallery available until <time dateTime={expiresAt}>{label}</time>. Save your photographs before this date.</p>;
}

export function PhoneSavingGuide() {
  return <details className={s.saving}>
    <summary className="cursor-pointer min-h-11 py-3 font-medium">How to save to your phone</summary>
    <p>iPhone / iPad: find the download in Files → Downloads. Tap a ZIP file to unzip it, open a photo, then tap Share → Save Image.</p>
    <p>Android: open your Files app and Downloads. Extract a ZIP if needed, then move the photos into Pictures to see them in your photo library.</p>
    <p>Keep a second copy on your computer or cloud storage. Saving a favorite in this gallery does not download the photograph.</p>
  </details>;
}

export function GalleryGuidance({ gallery }: { gallery: GuidanceGallery }) {
  const canDownload = gallery.downloads_enabled && (gallery.web_downloads || gallery.original_downloads);
  return <section aria-label="Saving your photographs" className="mb-8 text-sm">
    <a href="/dashboard" className="inline-flex min-h-11 items-center underline underline-offset-4 mb-3">Back to your session</a>
    {canDownload && <>
      <h3 className="font-medium mb-2">Keep your photographs</h3>
      {gallery.web_downloads && <p>Web size: smaller files for sharing online and on your phone.</p>}
      {gallery.original_downloads && <p>Original: full quality for printing and keeping a lasting copy.</p>}
      <PhoneSavingGuide />
    </>}
    <GalleryExpiration expiresAt={gallery.expires_at} />
  </section>;
}
