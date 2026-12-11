import type { GalleryDesign, ProofingSettings } from "./settings";
export type GalleryStatus = "draft" | "published" | "archived" | "deleted";
export type GalleryPrivacy = "password" | "unlisted" | "client_only" | "public";
export type PhotoStatus =
  "queued" | "uploading" | "processing" | "ready" | "failed";
export type Derivative = "fullscreen" | "preview" | "thumbnail" | "web";
export type Resolution = "original" | "web";
export interface Gallery {
  design?: GalleryDesign;
  proofing?: ProofingSettings;
  id: string;
  slug: string;
  title: string;
  status: GalleryStatus;
  privacy: GalleryPrivacy;
  client_name: string;
  client_email: string;
  client_session_id: string | null;
  inquiry_id: number | null;
  invoice_id: string | null;
  contract_id: string | null;
  session_date: string | null;
  location: string;
  category: string;
  welcome_message: string;
  is_practice: boolean;
  password_hash: string | null;
  download_pin_hash: string | null;
  access_version: number;
  revision: number;
  cover_photo_id: string | null;
  downloads_enabled: boolean;
  individual_downloads: boolean;
  gallery_downloads: boolean;
  original_downloads: boolean;
  web_downloads: boolean;
  require_download_email: boolean;
  expires_at: string | null;
  deleted_at: string | null;
  purging_at?: string | null;
  created_at: string;
  updated_at: string;
}
export interface GalleryPhoto {
  browser_attempt?: import("./browserDerivativeSchema").BrowserAttempt | null;
  id: string;
  gallery_id: string;
  original_filename: string;
  original_key: string;
  mime_type: string;
  size_bytes: number;
  checksum: string;
  status: PhotoStatus;
  width: number | null;
  height: number | null;
  capture_date: string | null;
  sort_order: number;
  hidden: boolean;
  version: number;
  upload_id: string | null;
  derivatives: Partial<
    Record<
      Derivative,
      { key: string; bytes: number; width: number; height: number }
    >
  >;
  error: string | null;
  created_at: string;
  uploaded_at?: string | null;
}
export interface GallerySet {
  id: string;
  gallery_id: string;
  name: string;
  sort_order: number;
  cover_photo_id: string | null;
}
export interface GalleryJob {
  id: string;
  gallery_id: string;
  photo_id: string | null;
  kind: "process" | "zip" | "purge";
  status: "queued" | "running" | "ready" | "failed";
  attempts: number;
  payload: {
    resolution?: Resolution;
    photo_ids?: string[];
    revision?: number;
    [key: string]: unknown;
  };
  result: {
    parts?: { key: string; filename: string; bytes: number }[];
    [key: string]: unknown;
  };
  progress: number;
  error: string | null;
  lease_token: string | null;
  lease_until: string | null;
  expires_at: string | null;
  created_at: string;
}
export interface PublicPhoto {
  id: string;
  filename: string;
  width: number;
  height: number;
  preview_url: string;
  fullscreen_url: string;
}
export type AdminGallery = Omit<
  Gallery,
  "password_hash" | "download_pin_hash"
> & {
  has_password: boolean;
  has_download_pin: boolean;
  photo_count?: number;
  storage_bytes?: number;
  cover_url?: string | null;
};
export interface PublicGallery {
  expires_at?: string | null;
  design?: GalleryDesign;
  proofing?: ProofingSettings;
  id: string;
  title: string;
  slug: string;
  session_date: string | null;
  welcome_message: string;
  is_practice: boolean;
  cover_url: string | null;
  sets: GallerySet[];
  downloads_enabled: boolean;
  individual_downloads: boolean;
  gallery_downloads: boolean;
  original_downloads: boolean;
  web_downloads: boolean;
  has_download_pin: boolean;
  require_download_email: boolean;
}
