import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { GALLERY_TABLES as T } from "./constants";
import { checked } from "./http";
import { adminGallery } from "./store";
import { galleryCover, photoUrl } from "./media";
import type { Gallery } from "./types";
const filters = z.object({
  inquiry_id: z
    .string()
    .regex(/^$|^\d+$/)
    .max(16)
    .default(""),
  q: z.string().max(160).default(""),
  sort: z.enum(["updated", "newest", "title", "session"]).default("updated"),
  status: z
    .enum(["all", "draft", "published", "archived", "expired", "deleted"])
    .default("all"),
  practice: z.enum(["true", "false"]).default("false"),
  offset: z.coerce.number().int().min(0).default(0),
  category: z.string().max(100).default(""),
  year: z
    .string()
    .regex(/^$|^\d{4}$/)
    .default(""),
  client: z.string().max(254).default(""),
  session_from: z.union([z.iso.date(), z.literal("")]).default(""),
  session_to: z.union([z.iso.date(), z.literal("")]).default(""),
  created_from: z.union([z.iso.date(), z.literal("")]).default(""),
});
export async function galleryDashboard(
  db: SupabaseClient,
  search: URLSearchParams,
) {
  const f = filters.parse(Object.fromEntries(search));
  const query = dashboardQuery(db, f);
  const sortColumn = { updated: "updated_at", newest: "created_at", title: "title", session: "session_date" }[f.sort];
  const [result, metricsResult] = await Promise.all([
    query
      .order(sortColumn, { ascending: f.sort === "title" })
      .order("id", { ascending: true })
      .range(f.offset, f.offset + 49),
    db.rpc("gallery_dashboard", { p_practice: f.practice === "true" }),
  ]);
  const rows = checked(result) as Gallery[];
  const metrics = checked(metricsResult) as Record<string, unknown> & {
    per_gallery: { id: string; photo_count: number; storage_bytes: number }[];
    storage_bytes: number;
  };
  const galleries = await Promise.all(
    rows.map((g) => dashboardCard(db, g, metrics.per_gallery)),
  );
  const price = process.env.GALLERY_STORAGE_PRICE_PER_GB_MONTH;
  const recent = checked(
    await db
      .from(T.activity)
      .select(
        "id,event,created_at,gallery_id,client_galleries!inner(is_practice,title)",
      )
      .eq("client_galleries.is_practice", f.practice === "true")
      .order("created_at", { ascending: false })
      .limit(12),
  );
  return {
    galleries,
    total: result.count ?? 0,
    next: (result.count ?? 0) > f.offset + 50 ? f.offset + 50 : null,
    metrics: {
      ...metrics,
      per_gallery: undefined,
      estimated_storage_cost: price
        ? (metrics.storage_bytes / 1e9) * Number(price)
        : null,
    },
    recent,
    storage_driver: process.env.GALLERY_STORAGE_DRIVER ?? "unconfigured",
  };
}

function dashboardQuery(db: SupabaseClient, f: z.infer<typeof filters>) {
  let query = db
    .from(T.galleries)
    .select("*", { count: "exact" })
    .eq("is_practice", f.practice === "true");
  if (f.status === "expired")
    query = query
      .eq("status", "published")
      .lte("expires_at", new Date().toISOString());
  else if (f.status !== "all") query = query.eq("status", f.status);
  else query = query.neq("status", "deleted");
  if (f.status === "published")
    query = query.or(
      `expires_at.is.null,expires_at.gt.${new Date().toISOString()}`,
    );
  if (f.q) {
    const q = f.q.replace(/[,%()\\]/g, " ");
    query = query.or(
      `title.ilike.%${q}%,client_name.ilike.%${q}%,client_email.ilike.%${q}%`,
    );
  }
  if (f.inquiry_id) query = query.eq("inquiry_id", Number(f.inquiry_id));
  if (f.category) query = query.eq("category", f.category);
  if (f.client) query = query.eq("client_email", f.client);
  if (f.year)
    query = query
      .gte("session_date", `${f.year}-01-01`)
      .lte("session_date", `${f.year}-12-31`);
  if (f.session_from) query = query.gte("session_date", f.session_from);
  if (f.session_to) query = query.lte("session_date", f.session_to);
  if (f.created_from) query = query.gte("created_at", f.created_from);
  return query;
}

async function dashboardCard(
  db: SupabaseClient,
  gallery: Gallery,
  totals: { id: string; photo_count: number; storage_bytes: number }[],
) {
  const photo = await galleryCover(db, gallery);
  const count = totals.find((p) => p.id === gallery.id);
  return {
    ...adminGallery(gallery),
    photo_count: count?.photo_count ?? 0,
    storage_bytes: count?.storage_bytes ?? 0,
    cover_url: photo ? await photoUrl(photo, "preview") : null,
  };
}
