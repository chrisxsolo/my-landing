"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GalleryDesign } from "@/lib/galleries/settings";
import type { PublicGallery } from "@/lib/galleries/types";
import {
  galleryApi,
  GalleryApiError,
  errorMessage,
} from "@/lib/galleries/client/api";
import { useClientPhotos } from "./useClientPhotos";
import { theme } from "./theme";
import { galleryPresentation } from "./presentation";
import GalleryHero from "./GalleryHero";
import GalleryCollectionHeader from "./GalleryCollectionHeader";
import { GalleryExpiration, GalleryGuidance } from "./GalleryGuidance";
import GalleryGate from "./GalleryGate";
import Lightbox from "./Lightbox";
import DownloadDialog, { type DownloadSelection } from "./DownloadDialog";
import { useFavorites } from "./favorites/useFavorites";
import FavoritesPanel from "./favorites/FavoritesPanel";
import FavoriteCollection from "./favorites/FavoriteCollection";
import PhotoGrid from "./favorites/PhotoGrid";
import s from "./gallery.module.css";
interface GalleryResponse {
  gallery: PublicGallery;
  preview: boolean;
}
export default function ClientGallery({
  slug,
  preview,
  draftDesign,
}: {
  slug: string;
  preview: boolean;
  draftDesign?: GalleryDesign;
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
  const [favoritesOnly, setFavoritesOnly] = useState(false);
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
  const favoritesEnabled =
    !!data &&
    !data.preview &&
    data.gallery.proofing?.favorites_enabled !== false;
  const favorites = useFavorites(url, favoritesEnabled);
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
  const gallery =
    data.preview && draftDesign
      ? { ...data.gallery, design: draftDesign }
      : data.gallery;
  const presentation = galleryPresentation(gallery.design);
  const canDownload =
    gallery.downloads_enabled &&
    (gallery.original_downloads || gallery.web_downloads);
  function browseSet(id: string) {
    setFavoritesOnly(false);
    changeSet(id);
  }
  const individual = canDownload && gallery.individual_downloads;
  const bulk = canDownload && gallery.gallery_downloads;
  return (
    <main
      {...presentation}
      className={`${s.page} ${presentation.className}`}
      style={{ ...theme, ...presentation.style }}
    >
      {data.preview && (
        <div className={s.banner}>
          Admin preview · this view does not grant client access
          {draftDesign && " · Unsaved design preview"}
        </div>
      )}
      {gallery.is_practice && <div className={s.banner}>Practice gallery</div>}
      <GalleryHero gallery={gallery} />
      <div className={s.content} id="photographs" tabIndex={-1}>
        <GalleryCollectionHeader gallery={gallery} />
        <nav
          className={s.toolbar}
          aria-label="Gallery photographs"
          data-gallery-toolbar
        >
          <div className={s.sets}>
            <button aria-pressed={!favoritesOnly && !setId} onClick={() => browseSet("")}>
              All photographs
            </button>
            {gallery.sets.map((set) => (
              <button
                key={set.id}
                aria-pressed={!favoritesOnly && setId === set.id}
                onClick={() => browseSet(set.id)}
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
        {gallery.proofing?.favorites_enabled !== false && (
          <details className={s.favorites} open={!!(favorites.settings.enabled || favorites.error || favorites.notice)}>
            <summary>
              {favorites.settings.enabled ? "Favorites & proofing" : "Favorites"}
              {!!favorites.active && <span> · {favorites.active.items.length} saved</span>}
            </summary>
            <FavoritesPanel
              favorites={favorites}
              only={favoritesOnly}
              setOnly={setFavoritesOnly}
              preview={data.preview}
              download={
                bulk && favorites.active?.items.some((item) => item.available)
                  ? () =>
                      setDownload({
                        photoIds: favorites
                          .active!.items.filter((item) => item.available)
                          .map((item) => item.photo_id),
                        label: `${favorites.active!.name} · favorites`,
                      })
                  : undefined
              }
            />
          </details>
        )}
        {gallery.expires_at && <div className={s.deadline}><GalleryExpiration expiresAt={gallery.expires_at} /></div>}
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
        {favoritesOnly && favoritesEnabled ? (
          <FavoriteCollection favorites={favorites} url={url} />
        ) : (
          <PhotoGrid
            photos={photos}
            open={setIndex}
            refresh={(id) => void refresh(id)}
            bulk={bulk}
            individual={individual}
            selected={selected}
            select={setSelected}
            download={setDownload}
            favorites={
              gallery.proofing?.favorites_enabled !== false
                ? favorites
                : undefined
            }
            preview={data.preview}
          />
        )}
        {!favoritesOnly && loadingPhotos && (
          <p role="status" className={s.status}>
            Loading photographs…
          </p>
        )}
        {!favoritesOnly && !loadingPhotos && !photos.length && !error && (
          <p className={s.status}>
            There are no photographs in this collection yet.
          </p>
        )}
        {!favoritesOnly && next !== null && (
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
        <GalleryGuidance gallery={gallery} showExpiration={false} />
        <p>SoloXSnaps · Photographs by Chris Solorzano</p>
      </footer>
      {index !== null && (
        <Lightbox
          photos={photos}
          favorite={
            gallery.proofing?.favorites_enabled !== false
              ? {
                  selected: !!favorites.active?.items.some(
                    (item) => item.photo_id === photos[index]?.id,
                  ),
                  disabled:
                    data.preview ||
                    favorites.loading ||
                    favorites.busy ||
                    !favorites.editable,
                  toggle: () =>
                    void favorites.write({
                      action: favorites.active?.items.some(
                        (item) => item.photo_id === photos[index]?.id,
                      )
                        ? "remove_photo"
                        : "set_photo",
                      photo_id: photos[index]?.id,
                    }),
                }
              : undefined
          }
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
