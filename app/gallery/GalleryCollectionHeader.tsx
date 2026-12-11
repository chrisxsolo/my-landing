import Link from "next/link";
import type { PublicGallery } from "@/lib/galleries/types";
import s from "./gallery.module.css";

export default function GalleryCollectionHeader({ gallery }: { gallery: PublicGallery }) {
  const hasCover = gallery.design?.cover_style !== "none";
  return (
    <header className={s.intro}>
      <div>
        {hasCover ? <h2>Photographs</h2> : <h1>{gallery.title}</h1>}
        {gallery.welcome_message && <p>{gallery.welcome_message}</p>}
      </div>
      {!hasCover && (
        <Link href="/dashboard" className={s.sessionLink}>
          <span aria-hidden="true">←</span> Back to your session
        </Link>
      )}
    </header>
  );
}
