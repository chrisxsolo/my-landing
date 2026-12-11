"use client";

// Full-screen viewer for one reference photo with its notes and source. Focus
// handling (initial focus, Tab trap, focus return, scroll lock) is the hook
// the portfolio lightbox uses; Escape and arrows are handled by the parent,
// which owns the selection.

import Image from "next/image";
import { useRef } from "react";
import useDialogFocus from "@/app/components/photoGallery/useDialogFocus";
import { inspirationAltText } from "@/lib/couplesPosingGuide";
import type { ReferencePhoto } from "./ReferencePhotos";
import styles from "./referencePhotos.module.css";

type Props = {
  image: ReferencePhoto;
  position: number;
  total: number;
  onClose: () => void;
  onMove: (direction: number) => void;
  onTouchStart: (clientX: number) => void;
  onTouchEnd: (event: React.TouchEvent) => void;
};

export default function ReferencePhotoViewer({ image, position, total, onClose, onMove, onTouchStart, onTouchEnd }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useDialogFocus(dialogRef, closeRef);
  if (!image.image_url) return null;
  const notes = image.internal_notes || image.client_notes;
  const source = [image.creator_name, image.attribution_text].filter(Boolean).join(" · ");

  return (
    <div
      ref={dialogRef}
      className={styles.viewer}
      role="dialog"
      aria-modal="true"
      aria-label={`${image.title} (${position} of ${total})`}
      onClick={onClose}
      onTouchStart={(event) => onTouchStart(event.touches[0].clientX)}
      onTouchEnd={onTouchEnd}
    >
      <div className={styles.viewerPanel} onClick={(event) => event.stopPropagation()}>
        <button ref={closeRef} className={styles.closeButton} type="button" onClick={onClose} aria-label="Close photo">×</button>
        <div className={styles.viewerMedia}>
          <Image
            src={image.image_url}
            alt={inspirationAltText(image)}
            width={image.width || 1600}
            height={image.height || 2000}
            sizes="95vw"
            loading="eager"
          />
        </div>
        <div className={styles.viewerCopy}>
          <p className={styles.eyebrow}>{image.categories.join(" · ") || "Reference"}</p>
          <h2>{image.title}</h2>
          {notes && <p>{notes}</p>}
          {image.related_prompt_number && <p>Related pose: {image.related_prompt_number}</p>}
          {source && <p>Source: {source}</p>}
        </div>
        {total > 1 && (
          <div className={styles.viewerNav}>
            <button type="button" onClick={() => onMove(-1)}>Previous</button>
            <span aria-live="polite">{position} / {total}</span>
            <button type="button" onClick={() => onMove(1)}>Next</button>
          </div>
        )}
      </div>
    </div>
  );
}
