"use client";

// The reference photos of the private posing guide: a category filter, a
// two-column grid sized for a phone, and a full-screen viewer with the notes
// saved in Admin → Couples Posing Guide → Photos. Admin only, like the poses.

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { inspirationAltText } from "@/lib/couplesPosingGuide";
import ReferencePhotoViewer from "./ReferencePhotoViewer";
import useReferencePhotoWarmup, { warmReferencePhoto } from "./useReferencePhotoWarmup";
import styles from "./referencePhotos.module.css";

export type ReferencePhoto = {
  id: string;
  image_url: string | null;
  title: string;
  internal_notes: string | null;
  client_notes: string | null;
  creator_name: string | null;
  attribution_text: string | null;
  categories: string[];
  related_prompt_number: number | null;
  width: number | null;
  height: number | null;
  alt_text: string | null;
};

type Props = { photos: ReferencePhoto[]; categories: string[]; loadError: boolean };

const ALL = "All";
const SWIPE_DISTANCE_PX = 48;

export default function ReferencePhotos({ photos, categories, loadError }: Props) {
  const [category, setCategory] = useState(ALL);
  const [active, setActive] = useState<number | null>(null);
  const touchStart = useRef<number | null>(null);

  const visible = useMemo(
    () => (category === ALL ? photos : photos.filter((photo) => photo.categories.includes(category))),
    [category, photos],
  );
  const usedCategories = useMemo(
    () => categories.filter((name) => photos.some((photo) => photo.categories.includes(name))),
    [categories, photos],
  );
  useReferencePhotoWarmup(visible, active);

  const move = useCallback((direction: number) => {
    setActive((current) => {
      if (current === null || visible.length < 2) return current;
      return (current + direction + visible.length) % visible.length;
    });
  }, [visible.length]);

  useEffect(() => {
    if (active === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActive(null);
      if (event.key === "ArrowRight") move(1);
      if (event.key === "ArrowLeft") move(-1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, move]);

  function onTouchEnd(event: React.TouchEvent) {
    if (touchStart.current === null) return;
    const distance = event.changedTouches[0].clientX - touchStart.current;
    if (Math.abs(distance) > SWIPE_DISTANCE_PX) move(distance < 0 ? 1 : -1);
    touchStart.current = null;
  }

  function chooseCategory(next: string) {
    setActive(null);
    setCategory(next);
  }

  const selected = active === null ? null : visible[active];

  if (loadError) return <p className={styles.empty}>Couldn&rsquo;t load photos. Check your connection and refresh.</p>;
  if (photos.length === 0) {
    return <p className={styles.empty}>No reference photos yet. Add them in Manage → Photos.</p>;
  }

  return (
    <section className={styles.section} aria-label="Reference photos">
      <label className={styles.filter}>
        <span>Show</span>
        <select value={category} onChange={(event) => chooseCategory(event.target.value)}>
          <option value={ALL}>All photos ({photos.length})</option>
          {usedCategories.map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>

      <div className={styles.grid}>
        {visible.map((photo, index) => photo.image_url && (
          <button
            key={photo.id}
            type="button"
            className={styles.tile}
            onClick={() => setActive(index)}
            onPointerEnter={() => warmReferencePhoto(photo)}
            onFocus={() => warmReferencePhoto(photo)}
            aria-label={`Open ${photo.title}`}
          >
            <Image
              src={photo.image_url}
              alt={inspirationAltText(photo)}
              width={photo.width || 1200}
              height={photo.height || 1500}
              sizes="(max-width: 760px) 50vw, 250px"
            />
            <span>{photo.title}</span>
          </button>
        ))}
      </div>

      {selected && active !== null && (
        <ReferencePhotoViewer
          image={selected}
          position={active + 1}
          total={visible.length}
          onClose={() => setActive(null)}
          onMove={move}
          onTouchStart={(clientX) => { touchStart.current = clientX; }}
          onTouchEnd={onTouchEnd}
        />
      )}
    </section>
  );
}
