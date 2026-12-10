"use client";
import { useEffect, useState } from "react";
import type { GalleryDesign } from "@/lib/galleries/settings";
import { s } from "./ui";
import styles from "./design.module.css";
export default function DesignPreview({
  slug,
  design,
}: {
  slug: string;
  design: GalleryDesign;
}) {
  const [mobile, setMobile] = useState(false);
  const [displayed, setDisplayed] = useState(design);
  useEffect(() => {
    const timer = setTimeout(() => setDisplayed(design), 300);
    return () => clearTimeout(timer);
  }, [design]);
  const href = `/gallery/${encodeURIComponent(slug)}?${new URLSearchParams({ preview: "1", design: JSON.stringify(displayed) })}`;
  return (
    <section className={styles.preview} aria-label="Design preview">
      <div className={s.actions}>
        <h3>Preview your design</h3>
        <button
          type="button"
          className={s.button}
          aria-pressed={!mobile}
          onClick={() => setMobile(false)}
        >
          Desktop
        </button>
        <button
          type="button"
          className={s.button}
          aria-pressed={mobile}
          onClick={() => setMobile(true)}
        >
          Mobile
        </button>
        <a className={s.button} href={href} target="_blank" rel="noreferrer">
          Open preview ↗
        </a>
      </div>
      <p className={s.muted}>
        Changes appear here before you save. Scroll inside the preview to see
        the photographs.
      </p>
      <div className={styles.viewport}>
        <iframe
          title="Gallery design preview"
          src={href}
          className={styles.frame}
          style={{ width: mobile ? "390px" : "100%" }}
        />
      </div>
    </section>
  );
}
