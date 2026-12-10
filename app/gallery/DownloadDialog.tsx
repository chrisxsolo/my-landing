"use client";
import { useEffect, useRef, useState } from "react";
import type { PublicGallery } from "@/lib/galleries/types";
import {
  galleryApi,
  bytesLabel,
  errorMessage,
} from "@/lib/galleries/client/api";
import BrowserDownloadParts, {
  type BrowserManifest,
} from "./BrowserDownloadParts";
import { Modal } from "@/app/admin/galleries/ui";
import shared from "./gallery.module.css";
import downloadStyles from "./DownloadDialog.module.css";
const s = { ...shared, ...downloadStyles };
export interface DownloadSelection {
  photoId?: string;
  photoIds?: string[];
  setId?: string;
  label: string;
}
interface DownloadJob {
  status: string;
  progress: number;
  parts?: { url: string; filename: string; bytes: number }[];
  error?: string | null;
}
export default function DownloadDialog({
  gallery,
  selection,
  url,
  close,
}: {
  gallery: PublicGallery;
  selection: DownloadSelection;
  url: (path: string) => string;
  close: () => void;
}) {
  const [resolution, setResolution] = useState(
    gallery.original_downloads ? "original" : "web",
  );
  const [pin, setPin] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [jobId, setJobId] = useState("");
  const [job, setJob] = useState<DownloadJob>();
  const [single, setSingle] = useState("");
  const [manifest, setManifest] = useState<BrowserManifest>();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!jobId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await galleryApi<DownloadJob>(
          url(`/downloads/${jobId}`),
        );
        if (!active) return;
        setJob(result);
        if (result.status === "failed") {
          setError(
            result.error || "The download could not be prepared. Please retry.",
          );
          setBusy(false);
        } else if (result.status === "ready") setBusy(false);
        else timer = setTimeout(() => void poll(), 2000);
      } catch (e) {
        if (active) {
          setError(errorMessage(e));
          setBusy(false);
        }
      }
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [jobId, url]);
  async function request(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    setJob(undefined);
    setJobId("");
    setSingle("");
    setManifest(undefined);
    try {
      const body = {
        resolution,
        ...(pin ? { pin } : {}),
        ...(email ? { email } : {}),
        ...(selection.photoIds ? { photo_ids: selection.photoIds } : {}),
        ...(selection.setId ? { set_id: selection.setId } : {}),
      };
      if (selection.photoId) {
        const result = await galleryApi<{ url: string }>(
          url(`/photos/${selection.photoId}/download`),
          body,
        );
        if (mounted.current) {
          setSingle(result.url);
          setBusy(false);
        }
      } else {
        const result = await galleryApi<
          BrowserManifest | { job_id: string; mode?: "worker" }
        >(url("/downloads"), body);
        if (mounted.current) {
          if (result.mode === "browser") {
            setManifest(result);
            setBusy(false);
          } else setJobId(result.job_id);
        }
      }
    } catch (e) {
      if (mounted.current) {
        setError(errorMessage(e));
        setBusy(false);
      }
    }
  }
  function chooseResolution(value: string) {
    setResolution(value);
    setSingle("");
    setManifest(undefined);
    setJob(undefined);
    setJobId("");
    setError("");
  }
  const ready = !!single || job?.status === "ready";
  return (
    <Modal title="Download your photographs" close={close}>
      <p style={{ fontSize: 13, color: "var(--g-muted)", marginBottom: 22 }}>
        {selection.label}
      </p>
      <form onSubmit={request}>
        <div className={s.downloadOptions}>
          {gallery.original_downloads && (
            <button
              type="button"
              disabled={busy}
              aria-pressed={resolution === "original"}
              className={s.downloadOption}
              onClick={() => chooseResolution("original")}
            >
              <strong>Original</strong>
              <span>Full quality, perfect for printing</span>
            </button>
          )}
          {gallery.web_downloads && (
            <button
              type="button"
              disabled={busy}
              aria-pressed={resolution === "web"}
              className={s.downloadOption}
              onClick={() => chooseResolution("web")}
            >
              <strong>Web size</strong>
              <span>Smaller files, ready to share</span>
            </button>
          )}
        </div>
        {gallery.has_download_pin && (
          <label className={s.field}>
            Download PIN
            <input
              required
              type="password"
              autoComplete="off"
              className={s.input}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
            />
          </label>
        )}
        {gallery.require_download_email && (
          <label className={s.field}>
            Email address
            <input
              required
              type="email"
              autoComplete="email"
              className={s.input}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
        )}
        {error && (
          <p role="alert" className={s.error}>
            {error}
          </p>
        )}
        {busy && (
          <div role="status">
            <p>Preparing your photographs…</p>
            <progress
              aria-label="Download preparation"
              className={s.progress}
              max={100}
              value={job?.progress ?? 0}
            />
            <p className={s.saving}>
              Large galleries can take a few minutes. You can leave this dialog
              open while we prepare your files.
            </p>
          </div>
        )}
        {manifest ? (
          <BrowserDownloadParts
            key={manifest.job_id}
            manifest={manifest}
            url={url}
          />
        ) : ready ? (
          <div className={s.downloadParts}>
            {single ? (
              <a href={single} download>
                Save photograph ↓
              </a>
            ) : (
              job?.parts?.map((part, index) => (
                <a key={part.filename} href={part.url} download>
                  {(job.parts?.length ?? 0) > 1 ? `Part ${index + 1} · ` : ""}
                  {part.filename} · {bytesLabel(part.bytes)} ↓
                </a>
              ))
            )}
          </div>
        ) : (
          <button className={s.button} disabled={busy}>
            {busy
              ? "Preparing…"
              : error
                ? "Retry download"
                : "Prepare download"}
          </button>
        )}
        {(ready || manifest) && (
          <button type="submit" className={s.button} disabled={busy}>
            Prepare a fresh download
          </button>
        )}
        {ready && (
          <p role="status" style={{ fontSize: 12 }}>
            Your files are ready. Download links expire; prepare a new download
            if needed.
          </p>
        )}
        <div className={s.saving}>
          <strong>Saving on your phone</strong>
          <p>
            iPhone / iPad: find the download in Files → Downloads. Open a photo,
            tap Share, then Save Image. Unzip a gallery by tapping its ZIP file.
          </p>
          <p>
            Android: open Files → Downloads, extract the ZIP if needed, then
            move the photos into Pictures to see them in your photo library.
          </p>
        </div>
      </form>
    </Modal>
  );
}
