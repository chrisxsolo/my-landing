"use client";
import { useEffect, useRef, useState } from "react";
import {
  archiveParts,
  buildBrowserArchive,
  type ArchiveEntry,
} from "@/lib/galleries/client/browserArchive";
import {
  galleryApi,
  GalleryApiError,
  bytesLabel,
  errorMessage,
} from "@/lib/galleries/client/api";
import s from "./gallery.module.css";
import { withRetry } from "@/lib/galleries/client/uploadTransport";
export interface BrowserManifest {
  mode: "browser";
  job_id: string;
  entries: ArchiveEntry[];
  part_limit_bytes: number;
}
export default function BrowserDownloadParts({
  manifest,
  url,
}: {
  manifest: BrowserManifest;
  url: (path: string) => string;
}) {
  const parts = archiveParts(manifest.entries, manifest.part_limit_bytes);
  const [index, setIndex] = useState(0),
    [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(""),
    [error, setError] = useState("");
  const [loaded, setLoaded] = useState(0);
  const controller = useRef<AbortController | null>(null),
    objectUrl = useRef("");
  useEffect(
    () => () => {
      controller.current?.abort();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    },
    [],
  );
  const part = parts[index];
  if (!part) return <p>No photographs are available for this download.</p>;
  const filename = part.direct
    ? part.entries[0].filename
    : `gallery-part-${index + 1}.zip`;
  async function signed(entry: ArchiveEntry, signal: AbortSignal) {
    // Requesting a fresh photo URL rechecks access and does not create a
    // second archive. Keep bytes already prepared during transient outages.
    return withRetry(() => galleryApi<{ url: string; bytes: number }>(
      url(`/downloads/${manifest.job_id}/photo`),
      { photo_id: entry.photo_id },
      "POST",
      signal,
    ));
  }
  async function prepare() {
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    if (objectUrl.current) {
      URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = "";
    }
    setBusy(true);
    setReady("");
    setError("");
    setLoaded(0);
    try {
      let link: string;
      if (part.direct)
        link = (await signed(part.entries[0], active.signal)).url;
      else {
        const blob = await buildBrowserArchive(
          part,
          async (entry) => {
            const source = await signed(entry, active.signal);
            if (source.bytes !== entry.bytes)
              throw new Error("The gallery changed. Reopen the download.");
            return fetch(source.url, {
              signal: active.signal,
              cache: "no-store",
            });
          },
          active.signal,
          setLoaded,
        );
        link = URL.createObjectURL(blob);
        objectUrl.current = link;
      }
      if (!active.signal.aborted) setReady(link);
    } catch (cause) {
      if (!active.signal.aborted) setError(cause instanceof GalleryApiError && [403, 409, 410].includes(cause.status) ? "This download authorization expired or the gallery changed. Choose Prepare a fresh download below, then select the part you need." : errorMessage(cause));
    } finally {
      if (controller.current === active) setBusy(false);
    }
  }
  function change(next: number) {
    controller.current?.abort();
    controller.current = null;
    if (objectUrl.current) {
      URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = "";
    }
    setReady("");
    setError("");
    setBusy(false);
    setLoaded(0);
    setIndex(next);
  }
  return (
    <section aria-label="Gallery download parts" style={{ margin: "20px 0" }}>
      <p>
        <strong>
          Part {index + 1} of {parts.length}
        </strong>{" "}
        · {part.entries.length} photographs · {bytesLabel(part.bytes)}
      </p>
      <p className={s.saving}>
        Keep this tab open while your browser prepares each part. Save it before
        preparing the next. Larger individual photographs download directly.
      </p>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {busy && (
        <>
          <progress
            max={part.entries.reduce((sum, row) => sum + row.bytes, 0)}
            value={loaded}
            aria-label="Download part preparation"
          />
          <button
            type="button"
            className={s.button}
            onClick={() => {
              controller.current?.abort();
              setBusy(false);
            }}
          >
            Cancel preparation
          </button>
        </>
      )}
      {ready ? (
        <a className={s.button} href={ready} download={filename}>
          Save {filename} ↓
        </a>
      ) : (
        <button
          type="button"
          className={s.button}
          disabled={busy}
          onClick={() => void prepare()}
        >
          {busy
            ? "Preparing part…"
            : error
              ? "Retry this part"
              : part.direct
                ? "Prepare photograph"
                : "Prepare ZIP part"}
        </button>
      )}
      <div className={s.actions} style={{ marginTop: 16 }}>
        {parts.length > 1 && (
          <label>
            Download part{" "}
            <select aria-label="Download part" value={index} onChange={(event) => change(Number(event.target.value))}>
              {parts.map((item, position) => (
                <option key={position} value={position}>Part {position + 1} · {bytesLabel(item.bytes)}</option>
              ))}
            </select>
          </label>
        )}
        {index > 0 && (
          <button
            type="button"
            className={s.button}
            onClick={() => change(index - 1)}
          >
            Previous part
          </button>
        )}
        {index + 1 < parts.length && (
          <button
            type="button"
            className={s.button}
            disabled={!ready}
            onClick={() => change(index + 1)}
          >
            Prepare next part
          </button>
        )}
        {ready && (
          <button
            type="button"
            className={s.textButton}
            onClick={() => void prepare()}
          >
            Refresh this part
          </button>
        )}
      </div>
    </section>
  );
}
