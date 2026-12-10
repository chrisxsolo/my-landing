"use client";
import { useState } from "react";
import { galleryApi, errorMessage } from "@/lib/galleries/client/api";
import type { PublicPhoto } from "@/lib/galleries/types";
import type { Favorites } from "./useFavorites";
import FavoriteNote from "./FavoriteNote";
import FavoriteThumbnail from "./FavoriteThumbnail";
import Lightbox from "../Lightbox";
import s from "./favorites.module.css";
export default function FavoriteCollection({
  favorites: f,
  url,
}: {
  favorites: Favorites;
  url: (path: string) => string;
}) {
  const [photo, setPhoto] = useState<PublicPhoto>();
  const [error, setError] = useState("");
  async function open(item: NonNullable<typeof f.active>["items"][number]) {
    try {
      const value = await galleryApi<{
        preview_url: string;
        fullscreen_url: string;
      }>(url(`/photos/${item.photo_id}`));
      setPhoto({
        id: item.photo_id,
        filename: item.filename,
        width: 1,
        height: 1,
        ...value,
      });
      setError("");
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }
  return (
    <section aria-label="Favorite photographs">
      {error && <p role="alert">{error}</p>}
      {!f.active?.items.length && (
        <p className={s.message}>
          No favorites yet. View all photographs and tap a heart to add one.
        </p>
      )}
      <div className={s.collection}>
        {f.active?.items.map((item) => (
          <article className={s.item} key={item.photo_id}>
            <div className={s.thumbnail}>
              <FavoriteThumbnail
                item={item}
                photoUrl={url(`/photos/${item.photo_id}`)}
                open={() => void open(item)}
              />
            </div>
            <div className={s.itemDetails}>
              <div className={s.row}>
                <span>{item.filename || "Unavailable photograph"}</span>
                <button
                  disabled={f.busy || !f.editable}
                  onClick={() =>
                    void f.write({
                      action: "remove_photo",
                      photo_id: item.photo_id,
                    })
                  }
                >
                  Remove
                </button>
              </div>
              {f.settings.notes_enabled && item.available && (
                <FavoriteNote
                  key={`${f.active?.id}:${item.photo_id}:${item.note}`}
                  value={item.note}
                  filename={item.filename}
                  disabled={f.busy || !f.editable}
                  save={(note) =>
                    f.write({
                      action: "set_note",
                      photo_id: item.photo_id,
                      note,
                    })
                  }
                />
              )}
            </div>
          </article>
        ))}
      </div>
      {photo && (
        <Lightbox
          photos={[photo]}
          index={0}
          setIndex={() => {}}
          close={() => setPhoto(undefined)}
          refresh={() => {
            const item = f.active?.items.find(
              (entry) => entry.photo_id === photo.id,
            );
            if (item) void open(item);
          }}
          favorite={{
            selected: true,
            disabled: f.busy || !f.editable,
            toggle: () => {
              void f.write({ action: "remove_photo", photo_id: photo.id });
              setPhoto(undefined);
            },
          }}
        />
      )}
    </section>
  );
}
