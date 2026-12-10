export interface FavoriteItem {
  photo_id: string;
  note: string;
  filename: string;
  preview_url: string | null;
  available: boolean;
}
export interface FavoriteList {
  id: string;
  gallery_id: string;
  name: string;
  email: string;
  status: "draft" | "submitted" | "reviewed";
  locked: boolean;
  submitted_at: string | null;
  reviewed_at: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
  items: FavoriteItem[];
}
export const FAVORITE_TABLES = {
  lists: "gallery_favorite_lists",
  items: "gallery_favorite_items",
} as const;
