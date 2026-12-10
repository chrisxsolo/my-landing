"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useRef, useState } from "react";
import type { PublicGallery } from "@/lib/galleries/types";
import {
  galleryApi,
  GalleryApiError,
  errorMessage,
} from "@/lib/galleries/client/api";
import { useClientPhotos } from "./useClientPhotos";
import { theme } from "./theme";
import GalleryHero from "./GalleryHero";
import GalleryGate from "./GalleryGate";
import Lightbox from "./Lightbox";
import DownloadDialog, { type DownloadSelection } from "./DownloadDialog";
import s from "./gallery.module.css";
interface GalleryResponse {
  gallery: PublicGallery;
  preview: boolean;
}
export default function ClientGallery({
  slug,
  preview,
}: {
  slug: string;
  preview: boolean;
}) {
  const [data, setData] = useState<GalleryResponse>();
  const [gate, setGate] = useState<
    "loading" | "access" | "unavailable" | "error"
  >("loading");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [index, setIndex] = useState<number | null>(null);
  const [download, setDownload] = useState<DownloadSelection>();
  const initial = useRef<Promise<GalleryResponse> | null>(null);
  const shareLink = useRef("");
  const refreshed = useRef(new Set<string>());
  const url = useCallback(
    (path = "") =>
      `/api/galleries/${encodeURIComponent(slug)}${path}${path.includes("?") ? "&" : "?"}${preview ? "preview=1" : ""}`,
    [slug, preview],
  );
  function handleError(cause: unknown) {
    setError(errorMessage(cause));
    setGate(
      cause instanceof GalleryApiError && cause.status === 401
        ? "access"
        : cause instanceof GalleryApiError && cause.status === 404
          ? "unavailable"
          : "error",
    );
  }
  useEffect(() => {
    let active = true;
    if (!initial.current) {
      const token = new URLSearchParams(window.location.hash.slice(1)).get(
        "access",
      );
      shareLink.current = token
        ? window.location.href
        : `${window.location.origin}/gallery/${slug}`;
      if (window.location.hash)
        history.replaceState(
          null,
          "",
          window.location.pathname + window.location.search,
        );
      initial.current = (async () => {
        if (token) await galleryApi(url("/access"), { token });
        return galleryApi<GalleryResponse>(url());
      })();
    }
    initial.current
      .then((value) => {
        if (active) {
          setData(value);
          setError("");
        }
      })
      .catch((cause) => {
        if (active) handleError(cause);
      });
    return () => {
      active = false;
    };
  }, [slug, url]);
  const { photos, setPhotos, setId, changeSet, next, loadingPhotos, more } =
    useClientPhotos({ data, url, setSelected, setIndex, setError });
  async function unlock(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await galleryApi(url("/access"), { password });
      setData(await galleryApi<GalleryResponse>(url()));
      setPassword("");
    } catch (cause) {
      if (cause instanceof GalleryApiError && cause.status === 403) {
        setError(errorMessage(cause));
        setGate("access");
      } else handleError(cause);
    } finally {
      setBusy(false);
    }
  }
  async function retry() {
    setBusy(true);
    try {
      setData(await galleryApi<GalleryResponse>(url()));
      setError("");
    } catch (cause) {
      handleError(cause);
    } finally {
      setBusy(false);
    }
  }
  async function share() {
    try {
      await navigator.clipboard.writeText(shareLink.current);
      setNotice("Gallery link copied.");
    } catch {
      setNotice("Copy the gallery address from your browser to share it.");
    }
  }
  async function refresh(id: string) {
    if (refreshed.current.has(id)) {
      setError("A photograph could not load. Refresh this page to try again.");
      return;
    }
    refreshed.current.add(id);
    try {
      const value = await galleryApi<{
        preview_url: string;
        fullscreen_url: string;
      }>(url(`/photos/${id}`));
      setPhotos((old) =>
        old.map((photo) => (photo.id === id ? { ...photo, ...value } : photo)),
      );
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }
  if (!data)
    return (
      <main className={s.page} style={theme}>
        <GalleryGate
          gate={gate}
          password={password}
          setPassword={setPassword}
          error={error}
          busy={busy}
          unlock={unlock}
          retry={retry}
        />
      </main>
    );
  const gallery = data.gallery;
  const canDownload =
    gallery.downloads_enabled &&
    (gallery.original_downloads || gallery.web_downloads);
  const individual = canDownload && gallery.individual_downloads;
  const bulk = canDownload && gallery.gallery_downloads;
  return (
    <main className={s.page} style={theme}>
      {data.preview && (
        <div className={s.banner}>
          Admin preview · this view does not grant client access
        </div>
      )}
      {gallery.is_practice && <div className={s.banner}>Practice gallery</div>}
      <GalleryHero gallery={gallery} />
      <div className={s.content} id="photographs">
        <section className={s.intro}>
          <p className={s.brand}>Made to be remembered</p>
          <h2>{gallery.title}</h2>
          {gallery.welcome_message ? (
            <p>{gallery.welcome_message}</p>
          ) : (
            <p>
              Your moments, beautifully preserved. Take your time and enjoy the
              collection.
            </p>
          )}
        </section>
        <nav className={s.toolbar} aria-label="Gallery photographs">
          <div className={s.sets}>
            <button aria-pressed={!setId} onClick={() => changeSet("")}>
              All photographs
            </button>
            {gallery.sets.map((set) => (
              <button
                key={set.id}
                aria-pressed={setId === set.id}
                onClick={() => changeSet(set.id)}
              >
                {set.name}
              </button>
            ))}
          </div>
          <div className={s.actions}>
            <button className={s.textButton} onClick={() => void share()}>
              Share ↗
            </button>
            {bulk && (
              <button
                className={s.textButton}
                onClick={() =>
                  setDownload({
                    ...(setId ? { setId } : {}),
                    label: setId
                      ? (gallery.sets.find((set) => set.id === setId)?.name ??
                        "Current set")
                      : "Complete gallery",
                  })
                }
              >
                Download {setId ? "set" : "gallery"} ↓
              </button>
            )}
            {!!selected.length && bulk && (
              <button
                className={s.textButton}
                onClick={() =>
                  setDownload({
                    photoIds: selected,
                    label: `${selected.length} selected photographs`,
                  })
                }
              >
                Download selected ({selected.length}) ↓
              </button>
            )}
          </div>
        </nav>
        {notice && (
          <div className={s.banner} role="status">
            {notice} <button onClick={() => setNotice("")}>Dismiss</button>
          </div>
        )}
        {error && (
          <p className={s.error} role="alert">
            {error} <button onClick={() => void retry()}>Retry</button>
          </p>
        )}
        <div className={s.masonry}>
          {photos.map((photo, i) => (
            <article className={s.photo} key={photo.id}>
              <button
                className={s.photoOpen}
                aria-label={`Open ${photo.filename}`}
                onClick={() => setIndex(i)}
              >
                <img
                  src={photo.preview_url}
                  alt={photo.filename}
                  width={photo.width}
                  height={photo.height}
                  loading="lazy"
                  decoding="async"
                  onError={() => void refresh(photo.id)}
                />
              </button>
              {bulk && (
                <label className={s.select}>
                  <input
                    type="checkbox"
                    aria-label={`Select ${photo.filename} for download`}
                    checked={selected.includes(photo.id)}
                    onChange={(e) =>
                      setSelected((old) =>
                        e.target.checked
                          ? [...old, photo.id]
                          : old.filter((id) => id !== photo.id),
                      )
                    }
                  />
                </label>
              )}
              {individual && (
                <button
                  className={s.downloadIcon}
                  aria-label={`Download ${photo.filename}`}
                  onClick={() =>
                    setDownload({ photoId: photo.id, label: photo.filename })
                  }
                >
                  ↓
                </button>
              )}
            </article>
          ))}
        </div>
        {loadingPhotos && (
          <p role="status" className={s.status}>
            Loading photographs…
          </p>
        )}
        {!loadingPhotos && !photos.length && !error && (
          <p className={s.status}>
            There are no photographs in this collection yet.
          </p>
        )}
        {next !== null && (
          <button
            disabled={loadingPhotos}
            className={`${s.button} ${s.loadMore}`}
            onClick={() => void more()}
          >
            Load more photographs
          </button>
        )}
      </div>
      <footer className={s.footer}>
        SoloXSnaps · With you, in every moment
      </footer>
      {index !== null && (
        <Lightbox
          photos={photos}
          index={index}
          setIndex={setIndex}
          close={() => setIndex(null)}
          refresh={(id) => void refresh(id)}
          download={
            individual
              ? () => {
                  setDownload({
                    photoId: photos[index].id,
                    label: photos[index].filename,
                  });
                  setIndex(null);
                }
              : undefined
          }
        />
      )}
      {download && (
        <DownloadDialog
          gallery={gallery}
          selection={download}
          url={url}
          close={() => setDownload(undefined)}
        />
      )}
    </main>
  );
}
