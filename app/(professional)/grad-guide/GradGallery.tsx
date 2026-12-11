// Renders the same server-fetched photos used by the guide cover.
import { PUBLIC_PHOTO_SIZES } from "@/lib/publicPhotoSizes";
import OptimizedPhoto from "@/app/components/OptimizedPhoto";
import type { GradPhoto } from "@/lib/gradGuideData";

export default function GradGallery({ photos }: { photos: GradPhoto[] }) {

  if (photos.length === 0) {
    return (
      <div className="gg-empty" data-reveal>
        <p style={{ fontSize: 34, margin: "0 0 10px" }}>📷</p>
        <p style={{ margin: 0, fontWeight: 760, color: "var(--ink)" }}>
          Recent sessions appear here soon.
        </p>
      </div>
    );
  }

  return (
    <div className="gg-gallery">
      {photos.map((photo) => (
        <div key={photo.id} className="gg-photo" data-reveal data-delay="1">
          <OptimizedPhoto
            src={photo.image_url}
            alt={photo.caption || "Graduation photo"}
            sizes={PUBLIC_PHOTO_SIZES.gradGallery}
            quality={75}
          />
          {photo.caption && (
            <div className="gg-photo-cap">
              <span>{photo.caption}</span>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
