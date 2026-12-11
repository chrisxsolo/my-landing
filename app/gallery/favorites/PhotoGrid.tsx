/* eslint-disable @next/next/no-img-element */
import type { CSSProperties } from "react";
import type { PublicPhoto } from "@/lib/galleries/types";
import type { DownloadSelection } from "../DownloadDialog";
import type { Favorites } from "./useFavorites";
import FavoriteButton from "./FavoriteButton";
import s from "../gallery.module.css";
export default function PhotoGrid({
  photos,
  open,
  refresh,
  bulk,
  individual,
  selected,
  select,
  download,
  favorites,
  preview = false,
}: {
  photos: PublicPhoto[];
  open: (index: number) => void;
  refresh: (id: string) => void;
  bulk: boolean;
  individual: boolean;
  selected: string[];
  select: (ids: string[]) => void;
  download: (selection: DownloadSelection) => void;
  favorites?: Favorites;
  preview?: boolean;
}) {
  return (
    <div className={s.masonry} data-gallery-grid>
      {photos.map((photo, i) => (
        <article
          className={s.photo}
          key={photo.id}
          style={
            {
              "--photo-delay": `${Math.min(i, 8) * 20}ms`,
              "--photo-ratio": Math.max(
                0.1,
                photo.width / Math.max(1, photo.height),
              ),
            } as CSSProperties
          }
        >
          <button
            className={s.photoOpen}
            aria-label={`Open ${photo.filename}`}
            onClick={() => open(i)}
          >
            <img
              src={photo.preview_url}
              alt={photo.filename}
              width={photo.width}
              height={photo.height}
              loading="lazy"
              decoding="async"
              onError={() => refresh(photo.id)}
            />
          </button>
          {favorites && (
            <FavoriteButton
              overlay
              selected={
                !!favorites.active?.items.some(
                  (item) => item.photo_id === photo.id,
                )
              }
              disabled={
                preview ||
                favorites.loading ||
                favorites.busy ||
                !favorites.editable
              }
              filename={photo.filename}
              toggle={() =>
                void favorites.write({
                  action: favorites.active?.items.some(
                    (item) => item.photo_id === photo.id,
                  )
                    ? "remove_photo"
                    : "set_photo",
                  photo_id: photo.id,
                })
              }
            />
          )}
          {bulk && (
            <label className={s.select}>
              <input
                type="checkbox"
                aria-label={`Select ${photo.filename} for download`}
                checked={selected.includes(photo.id)}
                onChange={(e) =>
                  select(
                    e.target.checked
                      ? [...selected, photo.id]
                      : selected.filter((id) => id !== photo.id),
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
                download({ photoId: photo.id, label: photo.filename })
              }
            >
              ↓
            </button>
          )}
        </article>
      ))}
    </div>
  );
}
