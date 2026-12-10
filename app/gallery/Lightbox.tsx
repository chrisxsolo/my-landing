"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef } from "react";
import type { PublicPhoto } from "@/lib/galleries/types";
import FavoriteButton from "./favorites/FavoriteButton";
import shared from "./gallery.module.css";
import s from "./Lightbox.module.css";
export default function Lightbox({
  photos,
  index,
  setIndex,
  close,
  download,
  refresh,
  favorite,
}: {
  favorite?: { selected: boolean; disabled: boolean; toggle: () => void };
  photos: PublicPhoto[];
  index: number;
  setIndex: (index: number) => void;
  close: () => void;
  download?: () => void;
  refresh: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const touch = useRef<number | null>(null);
  const handlers = useRef({ index, setIndex, close });
  useEffect(() => {
    handlers.current = { index, setIndex, close };
  }, [index, setIndex, close]);
  useEffect(() => {
    const prior = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    const key = (e: KeyboardEvent) => {
      const current = handlers.current;
      if (e.key === "Escape") current.close();
      if (e.key === "ArrowRight")
        current.setIndex(Math.min(photos.length - 1, current.index + 1));
      if (e.key === "ArrowLeft")
        current.setIndex(Math.max(0, current.index - 1));
      if (e.key === "Tab") {
        const buttons = ref.current?.querySelectorAll<HTMLButtonElement>(
          "button:not(:disabled)",
        );
        if (!buttons?.length) return;
        const first = buttons[0],
          last = buttons[buttons.length - 1];
        if (
          e.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === ref.current)
        ) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      document.body.style.overflow = overflow;
      prior?.focus();
    };
  }, [photos.length]);
  useEffect(() => {
    for (const adjacent of [photos[index - 1], photos[index + 1]])
      if (adjacent) {
        const image = new Image();
        image.src = adjacent.fullscreen_url;
      }
  }, [index, photos]);
  const photo = photos[index];
  if (!photo) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Photograph ${index + 1} of ${photos.length}`}
      tabIndex={-1}
      ref={ref}
      className={s.lightbox}
      onTouchStart={(e) => {
        touch.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        if (touch.current === null) return;
        const dx = e.changedTouches[0].clientX - touch.current;
        if (Math.abs(dx) > 50)
          setIndex(
            Math.max(0, Math.min(photos.length - 1, index + (dx < 0 ? 1 : -1))),
          );
        touch.current = null;
      }}
    >
      <div className={s.lightboxTop}>
        <span>
          {index + 1} / {photos.length}
        </span>
        <div className={shared.actions}>
          {favorite && (
            <FavoriteButton {...favorite} filename={photo.filename} />
          )}
          {download && <button onClick={download}>Download ↓</button>}
          <button
            className={s.lightboxClose}
            aria-label="Close photograph"
            onClick={close}
          >
            ×
          </button>
        </div>
      </div>
      <button
        className={`${s.arrow} ${s.previous}`}
        aria-label="Previous photograph"
        disabled={index === 0}
        onClick={() => setIndex(index - 1)}
      >
        ‹
      </button>
      <img
        key={photo.id}
        className={s.lightboxImage}
        src={photo.fullscreen_url}
        alt={photo.filename}
        onError={() => refresh(photo.id)}
      />
      <button
        className={`${s.arrow} ${s.next}`}
        aria-label="Next photograph"
        disabled={index === photos.length - 1}
        onClick={() => setIndex(index + 1)}
      >
        ›
      </button>
      <p className={s.caption}>{photo.filename}</p>
    </div>
  );
}
