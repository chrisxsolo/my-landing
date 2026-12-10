import type { SupabaseClient } from "@supabase/supabase-js";
import { checked } from "../http";
import { GalleryError } from "../security";
import { GALLERY_TABLES } from "../constants";
import type { GalleryPhoto } from "../types";
import {
  FAVORITE_TABLES as T,
  type FavoriteList,
  type FavoriteItem,
} from "./types";
const ITEM_PAGE_SIZE = 100;
const LIST_FIELDS =
  "id,gallery_id,name,email,status,locked,submitted_at,reviewed_at,revision,created_at,updated_at";
async function presentItem(
  row: { photo_id: string; note: string },
  photo: GalleryPhoto | undefined,
  admin: boolean,
): Promise<FavoriteItem> {
  const available = !!photo && photo.status === "ready" && !photo.hidden;
  const visible = !!photo && (admin || available);
  return {
    photo_id: row.photo_id,
    note: visible ? row.note : "",
    filename: visible ? photo.original_filename : "",
    preview_url: null, // Media is authorized lazily when a thumbnail enters the viewport.
    available,
  };
}
async function listItems(
  db: SupabaseClient,
  galleryId: string,
  listId: string,
  admin: boolean,
): Promise<FavoriteItem[]> {
  const items: FavoriteItem[] = [];
  for (let offset = 0; ; offset += ITEM_PAGE_SIZE) {
    const rows =
      checked(
        await db
          .from(T.items)
          .select("photo_id,note")
          .eq("gallery_id", galleryId)
          .eq("list_id", listId)
          .order("photo_id")
          .range(offset, offset + ITEM_PAGE_SIZE - 1),
      ) ?? [];
    if (!rows.length) return items;
    const photos = checked(
      await db
        .from(GALLERY_TABLES.photos)
        .select("id,original_filename,status,hidden")
        .eq("gallery_id", galleryId)
        .in(
          "id",
          rows.map((row) => row.photo_id),
        ),
    ) as GalleryPhoto[];
    const byId = new Map(photos.map((photo) => [photo.id, photo]));
    items.push(
      ...(await Promise.all(
        rows.map((row) => presentItem(row, byId.get(row.photo_id), admin)),
      )),
    );
    if (rows.length < ITEM_PAGE_SIZE) return items;
  }
}
export async function favoriteLists(
  db: SupabaseClient,
  galleryId: string,
  owner: string | null,
  admin = false,
  listId?: string,
): Promise<FavoriteList[]> {
  if (!admin && !owner) return [];
  const lists: FavoriteList[] = [];
  for (let offset = 0; ; offset += 100) {
    let query = db
      .from(T.lists)
      .select(LIST_FIELDS)
      .eq("gallery_id", galleryId);
    if (!admin) query = query.eq("owner_hash", owner!);
    if (listId) query = query.eq("id", listId);
    const rows =
      checked(
        await query
          .order("created_at")
          .order("id")
          .range(offset, offset + 99),
      ) ?? [];
    lists.push(
      ...(await Promise.all(
        rows.map(
          async (row) =>
            ({
              ...row,
              items: await listItems(db, galleryId, row.id, admin),
            }) as FavoriteList,
        ),
      )),
    );
    if (rows.length < 100) return lists;
  }
}
export async function requireFavoriteList(
  db: SupabaseClient,
  galleryId: string,
  listId: string,
  owner: string | null,
  admin = false,
) {
  const list = (await favoriteLists(db, galleryId, owner, admin, listId))[0];
  if (!list) throw new GalleryError("Favorite list not found.", 404);
  return list;
}
export async function proofingRpc(
  db: SupabaseClient,
  name: string,
  args: Record<string, unknown>,
) {
  const result = await db.rpc(name, args);
  if (result.error && /^PT(400|403|404|409|422|429)$/.test(result.error.code))
    throw new GalleryError(
      result.error.message,
      Number(result.error.code.slice(2)),
    );
  return checked(result);
}
