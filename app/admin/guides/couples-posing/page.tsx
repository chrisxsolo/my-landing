// PRIVATE couples posing reference → /admin/guides/couples-posing
// Phone-first tool for use during shoots. The full directing language never
// reaches a signed-out visitor: the admin session cookie is checked here on the
// server before any prompt is loaded (the admin layout also gates on the client).
// Prompts and reference photos are managed in Admin → Couples Posing Guide
// (couples_posing_prompts, couples_inspiration_images).

import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isValidAdminSession } from "@/lib/adminAuthShared";
import { listCouplesPosingPrompts } from "@/lib/couplesPrompts";
import { listCouplesInspirationImages } from "@/lib/couplesInspiration";
import {
  COUPLES_INSPIRATION_CATEGORIES,
  COUPLES_PROMPT_CATEGORIES,
  type CouplesInspirationImage,
} from "@/lib/couplesPosingGuide";
import { C } from "@/lib/colors";
import CouplesPosingReference, { type ReferencePrompt } from "./CouplesPosingReference";
import type { ReferencePhoto } from "./ReferencePhotos";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Couples Posing Reference",
  robots: { index: false, follow: false },
};

function referenceVars(): CSSProperties {
  return {
    "--pr-page": C.proPage,
    "--pr-surface": C.white,
    "--pr-ink": C.ink,
    "--pr-ink-soft": C.inkSoft,
    "--pr-muted": C.muted,
    "--pr-accent": C.proAccent,
    "--pr-accent-dark": C.proAccentDark,
    "--pr-accent-soft": C.proAccentSoft,
    "--pr-accent-border": C.proAccentBorder,
    "--pr-border": C.proBorder,
    "--pr-shadow": C.proShadow,
    "--pr-star": C.proFilmEdge,
    "--pr-overlay": C.modalOverlay,
  } as CSSProperties;
}

/** Every pose with its directing language, or null when the load failed. */
async function loadPrompts(): Promise<ReferencePrompt[] | null> {
  try {
    const rows = await listCouplesPosingPrompts("photographer", true);
    return rows.map((row) => ({
      number: row.number,
      title: row.title,
      category: row.category,
      instructions: row.instructions,
      variation: row.variation ?? null,
      keywords: row.keywords,
    }));
  } catch (error) {
    console.error("[couples posing reference] prompts unavailable", error);
    return null;
  }
}

/** Every reference photo, private ones included, or null when the load failed. */
async function loadPhotos(): Promise<ReferencePhoto[] | null> {
  try {
    const rows = await listCouplesInspirationImages("photographer") as CouplesInspirationImage[];
    return rows.map((row) => ({
      id: row.id,
      image_url: row.image_url,
      title: row.title,
      internal_notes: row.internal_notes,
      client_notes: row.client_notes,
      creator_name: row.creator_name,
      attribution_text: row.attribution_text,
      categories: row.categories,
      related_prompt_number: row.related_prompt_number,
      width: row.width,
      height: row.height,
      alt_text: row.alt_text,
    }));
  } catch (error) {
    console.error("[couples posing reference] photos unavailable", error);
    return null;
  }
}

export default async function CouplesPosingReferencePage() {
  const cookieStore = await cookies();
  const isAdmin = isValidAdminSession(cookieStore.get("admin_session")?.value, process.env.ADMIN_SESSION_SECRET);
  if (!isAdmin) redirect("/admin");

  const [prompts, photos] = await Promise.all([loadPrompts(), loadPhotos()]);

  return (
    <div style={referenceVars()}>
      <CouplesPosingReference
        prompts={prompts ?? []}
        categories={[...COUPLES_PROMPT_CATEGORIES]}
        loadError={prompts === null}
        photos={photos ?? []}
        photoCategories={[...COUPLES_INSPIRATION_CATEGORIES]}
        photosError={photos === null}
      />
    </div>
  );
}
