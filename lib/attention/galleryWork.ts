import type { SupabaseClient } from "@supabase/supabase-js";
import { GALLERY_TABLES } from "@/lib/galleries/constants";
import { FAVORITE_TABLES } from "@/lib/galleries/proofing/types";
import { EMAIL_SHARES_TABLE } from "@/lib/galleries/shareEmailStore";
import type { AttentionItem } from "./items";
import { fetchAllPages } from "@/lib/supabasePaging";

export async function galleryWork(db: SupabaseClient) {
  const galleries = await db.from(GALLERY_TABLES.galleries).select("id,title,client_name,status,created_at")
    .eq("is_practice", false).in("status", ["draft", "published"]).order("created_at", { ascending: false }).limit(1000);
  if (galleries.error) throw galleries.error;
  const rows = galleries.data ?? [];
  if (!rows.length) return { items: [], limited: false };
  const ids = rows.map(row => row.id);
  const [selections, sent, photos] = await Promise.all([
    db.from(FAVORITE_TABLES.lists).select("id,gallery_id,name,submitted_at").in("gallery_id", ids).eq("status", "submitted").limit(1000),
    fetchAllPages<{ gallery_id: string }>((from, to) => db.from(EMAIL_SHARES_TABLE).select("gallery_id").in("gallery_id", ids).eq("status", "sent").order("id").range(from, to), "gallery delivery history"),
    fetchAllPages<{ gallery_id: string; status: string }>((from, to) => db.from(GALLERY_TABLES.photos).select("gallery_id,status").in("gallery_id", ids).order("id").range(from, to), "gallery photo readiness"),
  ]);
  if (selections.error) throw selections.error;
  const byId = new Map(rows.map(row => [row.id, row]));
  const items: AttentionItem[] = (selections.data ?? []).flatMap(list => {
    const gallery = byId.get(list.gallery_id);
    return gallery ? [{ id: `selection-${list.id}`, kind: "selections" as const, title: `${gallery.title} · ${gallery.client_name || "Client"}`,
      detail: `${list.name} submitted for review`, date: list.submitted_at, action: "Review selections", href: `/admin/galleries/${gallery.id}` }] : [];
  });
  const delivered = new Set(sent.map(row => row.gallery_id));
  for (const gallery of rows) {
    const media = photos.filter(photo => photo.gallery_id === gallery.id);
    if (delivered.has(gallery.id) || !media.length || media.some(photo => photo.status !== "ready")) continue;
    items.push({ id: `delivery-${gallery.id}`, kind: "delivery", title: `${gallery.title} · ${gallery.client_name || "Client"}`,
      detail: gallery.status === "published" ? "Published · no delivery email recorded" : "Photos processed · review and publish", date: gallery.created_at,
      action: gallery.status === "published" ? "Review delivery" : "Review gallery", href: `/admin/galleries/${gallery.id}` });
  }
  return { items, limited: rows.length === 1000 || selections.data?.length === 1000 };
}
