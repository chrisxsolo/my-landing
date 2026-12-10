"use client";
import type { AdminGallery, GallerySet } from "@/lib/galleries/types";
import GalleryPhotos from "./GalleryPhotos";
import GallerySettings from "./GallerySettings";
import DesignPanel from "./DesignPanel";
import ActivityPanel from "./ActivityPanel";
import DeliveryPanel from "./DeliveryPanel";
import ProofingSettingsPanel from "./proofing/ProofingSettingsPanel";
import FavoriteReviewPanel from "./proofing/FavoriteReviewPanel";
import { s, type Toast } from "./ui";
export default function EditorTabs({
  gallery,
  sets,
  tab,
  setTab,
  reload,
  onSave,
  showToast,
}: {
  gallery: AdminGallery;
  sets: GallerySet[];
  tab: string;
  setTab: (tab: string) => void;
  reload: () => Promise<void>;
  onSave: (gallery: AdminGallery) => void;
  showToast: Toast;
}) {
  const locked = gallery.status === "deleted" || gallery.status === "archived";
  const tabs = locked
    ? ["favorites", "activity", "delivery"]
    : ["photos", "design", "settings", "favorites", "activity", "delivery"];
  const current = tabs.includes(tab) ? tab : tabs[0];
  return (
    <>
      <nav className={s.tabs} aria-label="Gallery editor">
        {tabs.map((name) => (
          <button
            key={name}
            className={`${s.tab} ${current === name ? s.active : ""}`}
            aria-pressed={current === name}
          onClick={() => setTab(name)}
          >
            {name[0].toUpperCase() + name.slice(1)}
          </button>
        ))}
      </nav>
      {current === "photos" && (
        <GalleryPhotos
          gallery={gallery}
          sets={sets}
          reload={reload}
          showToast={showToast}
        />
      )}
      {current === "design" && (
        <DesignPanel
          key={
            JSON.stringify(gallery.design) + JSON.stringify(gallery.proofing)
          }
          gallery={gallery}
          onSave={onSave}
          showToast={showToast}
        />
      )}
      {current === "settings" && (
        <>
          <GallerySettings
            key={JSON.stringify(gallery)}
            gallery={gallery}
            onSave={onSave}
            showToast={showToast}
          />
          <ProofingSettingsPanel
            key={JSON.stringify(gallery.proofing)}
            gallery={gallery}
            onSave={onSave}
            showToast={showToast}
          />
        </>
      )}
      {current === "favorites" && (
        <FavoriteReviewPanel
          gallery={gallery}
          showToast={showToast}
          reload={reload}
        />
      )}
      {current === "activity" && (
        <ActivityPanel id={gallery.id} showToast={showToast} />
      )}
      {current === "delivery" && (
        <DeliveryPanel gallery={gallery} showToast={showToast} />
      )}
    </>
  );
}
