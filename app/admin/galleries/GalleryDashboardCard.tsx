/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { C } from "@/lib/colors";
import type { AdminGallery } from "@/lib/galleries/types";
import { bytesLabel, errorMessage } from "@/lib/galleries/client/api";
import { SelectionCheckbox } from "../bulk/BulkToolbar";
import { s, type Toast } from "./ui";

export function GalleryDashboardCard({ gallery, checkedAt, checked, disabled, onSelect, showToast }: {
  gallery: AdminGallery; checkedAt: number; checked: boolean; disabled: boolean; onSelect: () => void; showToast: Toast;
}) {
  return <div className="relative min-w-0" style={checked ? { outline: `2px solid ${C.p1}`, outlineOffset: 2 } : undefined}>
    <div className="absolute left-2 top-2 z-10 rounded-lg" style={{ background: C.white }}>
      <SelectionCheckbox label={`Select gallery ${gallery.title}`} checked={checked} disabled={disabled} onChange={onSelect} />
    </div>
    <Link href={`/admin/galleries/${gallery.id}`} className={s.card} style={{ height: "auto" }}
      aria-disabled={disabled || undefined} onClick={event => { if (disabled) event.preventDefault(); }}>
      <div className={s.cover}>
        {gallery.cover_url ? <img src={gallery.cover_url} alt="" loading="lazy" /> : <span className={s.muted} style={{ fontSize: 28 }}>▧</span>}
      </div>
      <div className={s.cardBody}>
        <div className={s.actions} style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <span className={s.badge}>{gallery.status === "published" && gallery.expires_at && Date.parse(gallery.expires_at) <= checkedAt ? "Expired" : gallery.status}</span>
          {gallery.is_practice && <span className={s.small}>Practice</span>}
        </div>
        <h2>{gallery.title}</h2>
        <p className={`${s.muted} ${s.small}`}>
          {gallery.client_name || "Standalone gallery"}
          {gallery.session_date && ` · ${new Date(`${gallery.session_date}T12:00:00`).toLocaleDateString()}`}
        </p>
        <p className={`${s.muted} ${s.small}`} style={{ marginTop: 14 }}>
          {gallery.photo_count ?? 0} photographs · {bytesLabel(gallery.storage_bytes ?? 0)}
        </p>
      </div>
    </Link>
    <div className={s.actions} style={{ padding: 12, background: C.white }}>
      <a className={s.button} href={`/gallery/${gallery.slug}?preview=1`} target="_blank" rel="noreferrer">Preview</a>
      {gallery.status === "published" && (!gallery.expires_at || Date.parse(gallery.expires_at) > checkedAt) && <button className={s.button} disabled={disabled} onClick={async () => {
        try {
          if (gallery.expires_at && Date.parse(gallery.expires_at) <= Date.now()) throw new Error("This gallery has expired. Update its expiration before sharing.");
          await navigator.clipboard.writeText(`${window.location.origin}/gallery/${gallery.slug}`);
          showToast("Client gallery link copied");
        } catch (error) { console.error("[galleries] copy link failed", error); showToast(errorMessage(error), false); }
      }}>Copy client link</button>}
      {gallery.client_email && <Link className={s.button} href={`/admin?tab=clients&client=${encodeURIComponent(gallery.client_email)}`}>Open client</Link>}
    </div>
  </div>;
}
