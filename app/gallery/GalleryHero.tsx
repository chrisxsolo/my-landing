/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import type { CSSProperties } from "react";
import type { PublicGallery } from "@/lib/galleries/types";
import { designSchema } from "@/lib/galleries/settings";
import { C } from "@/lib/colors";
import s from "./hero.module.css";
export default function GalleryHero({ gallery }: { gallery: PublicGallery }) {
  const design = designSchema.parse(gallery.design ?? {});
  if (design.cover_style === "none") return null;
  const simple = design.cover_style === "minimal";
  const style = {
    "--cover-height": { full: "100svh", large: "60svh", medium: "45svh" }[
      design.cover_height
    ],
    "--cover-align": design.title_align,
    "--cover-focal": `${design.focal_x}% ${design.focal_y}%`,
    "--cover-overlay": design.overlay_opacity,
    "--cover-text": simple
      ? "var(--g-ink)"
      : design.text_tone === "light"
        ? C.white
        : C.document.ink,
    "--cover-shade": design.text_tone === "dark" ? C.white : C.document.ink,
    "--cover-background":
      design.text_tone === "dark" ? C.document.panel : C.document.heroFallback,
  } as CSSProperties;
  return (
    <section
      className={s.hero}
      data-style={design.cover_style}
      style={style}
      aria-label="Gallery cover"
    >
      {gallery.cover_url && (
        <img
          className={s.image}
          src={gallery.cover_url}
          alt=""
          fetchPriority="high"
        />
      )}
      <header className={s.masthead}>
        <p className={s.brand}>SoloXSnaps</p>
        <Link className={s.sessionLink} href="/dashboard"><span aria-hidden="true">←</span> Back to your session</Link>
      </header>
      <div className={s.title}>
        {gallery.session_date && (
          <p className={s.date}>
            {new Date(`${gallery.session_date}T12:00:00`).toLocaleDateString(
              undefined,
              { month: "long", day: "numeric", year: "numeric" },
            )}
          </p>
        )}
        <h1>{gallery.title}</h1>
        <a
          className={s.button}
          href="#photographs"
          onClick={(event) => {
            const photographs = document.getElementById("photographs");
            if (!photographs) return;
            event.preventDefault();
            photographs.focus({ preventScroll: true });
            photographs.scrollIntoView({
              behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
                .matches
                ? "instant"
                : "smooth",
            });
          }}
        >
          View gallery <span aria-hidden="true">↓</span>
        </a>
      </div>
    </section>
  );
}
