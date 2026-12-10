/* eslint-disable @next/next/no-img-element */
import type { PublicGallery } from "@/lib/galleries/types";
import s from "./gallery.module.css";
export default function GalleryHero({ gallery }: { gallery: PublicGallery }) {
  return (
    <section className={s.hero} aria-label="Gallery cover">
      {gallery.cover_url && (
        <img
          className={s.heroImage}
          src={gallery.cover_url}
          alt=""
          fetchPriority="high"
        />
      )}
      <p className={`${s.brand} ${s.heroBrand}`}>SoloXSnaps</p>
      <div>
        <p className={s.brand}>A collection of your moments</p>
        <h1>{gallery.title}</h1>
        {gallery.session_date && (
          <p className={s.date}>
            {new Date(`${gallery.session_date}T12:00:00`).toLocaleDateString(
              undefined,
              { month: "long", day: "numeric", year: "numeric" },
            )}
          </p>
        )}
        <a className={s.viewButton} href="#photographs">
          View gallery
        </a>
      </div>
      <p className={s.heroFooter}>Photographs by Chris Solorzano</p>
    </section>
  );
}
