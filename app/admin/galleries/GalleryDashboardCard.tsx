/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { C } from "@/lib/colors";
import type { AdminGallery } from "@/lib/galleries/types";
import { bytesLabel } from "@/lib/galleries/client/api";
import { SelectionCheckbox } from "../bulk/BulkToolbar";
import { s } from "./ui";

export function GalleryDashboardCard({ gallery, checkedAt, checked, disabled, onSelect }: {
  gallery: AdminGallery; checkedAt: number; checked: boolean; disabled: boolean; onSelect: () => void;
}) {
  return <div className="relative min-w-0" style={checked ? { outline: `2px solid ${C.p1}`, outlineOffset: 2 } : undefined}>
    <div className="absolute left-2 top-2 z-10 rounded-lg" style={{ background: C.white }}>
      <SelectionCheckbox label={`Select gallery ${gallery.title}`} checked={checked} disabled={disabled} onChange={onSelect} />
    </div>
    <Link href={`/admin/galleries/${gallery.id}`} className={s.card} style={{ height: "100%" }}
      aria-disabled={disabled || undefined} onClick={event => { if (disabled) event.preventDefault(); }}>
      <div className={s.cover}>
        {gallery.cover_url ? <img src={gallery.cover_url} alt="" loading="lazy" /> : <span className={s.muted} style={{ fontSize: 28 }}>▧</span>}
      </div>
      <div className={s.cardBody}>
        <div className={s.actions} style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <span className={s.badge}>{gallery.status === "published" && gallery.expires_at && Date.parse(gallery.expires_at) < checkedAt ? "Expired" : gallery.status}</span>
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
  </div>;
}
