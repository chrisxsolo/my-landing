import type { SupabaseClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { checked } from "./http";
import { activity } from "./store";
import { tokenHash, type GalleryAccess } from "./access";
import { galleryStorageDashboard } from "./storage/dashboard";
export const STORAGE_SETTINGS = "gallery_storage_settings";
export const STORAGE_SNAPSHOTS = "gallery_storage_snapshots";
export const storageSettingsSchema = z
  .object({
    storage_price: z.number().min(0).max(10000),
    operations_estimate: z.number().min(0).max(100000),
    processing_estimate: z.number().min(0).max(100000),
    compute_estimate: z.number().min(0).max(100000),
    alert_gb: z.number().positive().nullable(),
    alert_cost: z.number().positive().nullable(),
  })
  .strict();
export interface StorageRow {
  id: string;
  title: string;
  client_name: string;
  client_email: string;
  status: string;
  originals: number;
  previews: number;
  thumbnails: number;
  web: number;
  zips: number;
  photos: number;
}
const total = (r: StorageRow) =>
  Number(r.originals) +
  Number(r.previews) +
  Number(r.thumbnails) +
  Number(r.web) +
  Number(r.zips);
export async function storageReport(db: SupabaseClient, practice: boolean) {
  const [usage, configured, history] = await Promise.all([
    db.rpc("gallery_storage_report", { p_practice: practice }),
    db.from(STORAGE_SETTINGS).select("*").eq("id", true).maybeSingle(),
    db
      .from(STORAGE_SNAPSHOTS)
      .select("day,bytes")
      .eq("is_practice", practice)
      .order("day", { ascending: false })
      .limit(370),
  ]);
  const rows = (checked(usage) ?? []) as StorageRow[];
  const settings = checked(configured);
  const bytes = rows.reduce((sum, row) => sum + total(row), 0);
  const byClient = new Map<
    string,
    { name: string; email: string; bytes: number }
  >();
  for (const row of rows) {
    const key = row.client_email || row.id;
    const prior = byClient.get(key);
    byClient.set(key, {
      name: row.client_name || "Standalone gallery",
      email: row.client_email,
      bytes: (prior?.bytes ?? 0) + total(row),
    });
  }
  const storageCost = settings
    ? (bytes / 1e9) * Number(settings.storage_price)
    : null;
  const estimate = settings
    ? storageCost! +
      Number(settings.operations_estimate) +
      Number(settings.processing_estimate) +
      Number(settings.compute_estimate)
    : null;
  return {
    hosting: galleryStorageDashboard(),
    rows: rows
      .map((r) => ({ ...r, bytes: total(r) }))
      .sort((a, b) => b.bytes - a.bytes),
    clients: [...byClient.values()].sort((a, b) => b.bytes - a.bytes),
    bytes,
    settings,
    storage_cost: storageCost,
    estimated_total: estimate,
    history: checked(history),
    alerts: [
      settings?.alert_gb && bytes >= Number(settings.alert_gb) * 1e9
        ? "Storage threshold reached"
        : "",
      settings?.alert_cost && estimate! >= Number(settings.alert_cost)
        ? "Monthly estimate threshold reached"
        : "",
    ].filter(Boolean),
  };
}
export async function recordGalleryVisit(
  db: SupabaseClient,
  req: NextRequest,
  response: NextResponse,
  access: GalleryAccess,
) {
  if (access.admin) return;
  const name = `sx_gallery_visit_${access.gallery.id}`;
  const prior = req.cookies.get(name)?.value;
  const token =
    prior && /^[a-zA-Z0-9_-]{32}$/.test(prior)
      ? prior
      : randomBytes(24).toString("base64url");
  const allowed = checked(
    await db.rpc("gallery_rate_limit", {
      p_key: tokenHash(`visit:${access.gallery.id}:${token}`),
      p_limit: 1,
      p_seconds: 1800,
    }),
  );
  if (allowed)
    await activity(db, access.gallery.id, "gallery_visit", {
      identity: access.verified
        ? "verified"
        : access.email
          ? "invitation"
          : "anonymous",
    });
  response.cookies.set(name, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 1800,
  });
}
