"use client";
/* eslint-disable @next/next/no-img-element */
import { useState, type Dispatch, type SetStateAction } from "react";
import type { AdminGallery, GalleryPhoto } from "@/lib/galleries/types";
import { s } from "./ui";
export type AdminPhoto = GalleryPhoto & { thumbnail_url: string | null };
export default function PhotoGrid({
  visible,
  selected,
  setSelected,
  loading,
  setId,
  busy,
  gallery,
  reorder,
}: {
  visible: AdminPhoto[];
  selected: string[];
  setSelected: Dispatch<SetStateAction<string[]>>;
  loading: boolean;
  setId: string;
  busy: boolean;
  gallery: AdminGallery;
  reorder: (from: string, to: string) => Promise<void>;
}) {
  const [dragPhoto, setDragPhoto] = useState<string>();
  return loading ? (
    <p role="status" className={s.muted}>
      Loading photographs…
    </p>
  ) : !visible.length ? (
    <div className={s.empty}>
      <h2>
        {setId ? "This set is ready for photographs" : "Your story starts here"}
      </h2>
      <p>
        {setId
          ? "Select photos in All photographs, then move or copy them into this set."
          : "Upload your finished photographs, choose a cover, and publish when you’re ready."}
      </p>
    </div>
  ) : (
    <>
      <p className={`${s.muted} ${s.small}`} style={{ marginBottom: 12 }}>
        Drag photographs to reorder, or use each photograph’s earlier and later
        buttons.
      </p>
      <div className={s.photos}>
        {visible.map((photo, index) => (
          <article
            key={photo.id}
            className={s.photo}
            data-selected={selected.includes(photo.id)}
            draggable={!busy}
            onDragStart={() => setDragPhoto(photo.id)}
            onDragEnd={() => setDragPhoto(undefined)}
            onDragOver={(e) => {
              if (dragPhoto) e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragPhoto) void reorder(dragPhoto, photo.id);
              setDragPhoto(undefined);
            }}
          >
            {photo.thumbnail_url ? (
              <img
                src={photo.thumbnail_url}
                alt={photo.original_filename}
                loading="lazy"
              />
            ) : (
              <div className={s.cover}>
                <span>{photo.status}</span>
              </div>
            )}
            <label>
              <input
                type="checkbox"
                checked={selected.includes(photo.id)}
                onChange={(e) =>
                  setSelected((old) =>
                    e.target.checked
                      ? [...old, photo.id]
                      : old.filter((id) => id !== photo.id),
                  )
                }
              />
              {photo.original_filename}
            </label>
            <div className={s.photoTools}>
              <span className={s.muted}>
                {photo.hidden
                  ? "Hidden"
                  : gallery.cover_photo_id === photo.id
                    ? "Cover"
                    : photo.status}
              </span>
              <div>
                <button
                  disabled={busy || index === 0}
                  aria-label={`Move ${photo.original_filename} earlier`}
                  onClick={() => void reorder(photo.id, visible[index - 1].id)}
                >
                  ←
                </button>
                <button
                  disabled={busy || index === visible.length - 1}
                  aria-label={`Move ${photo.original_filename} later`}
                  onClick={() => void reorder(photo.id, visible[index + 1].id)}
                >
                  →
                </button>
              </div>
            </div>
            {photo.error && (
              <p className={s.small} style={{ color: "var(--g-red)" }}>
                {photo.error}
              </p>
            )}
          </article>
        ))}
      </div>
    </>
  );
}
