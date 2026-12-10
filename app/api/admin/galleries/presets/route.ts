import { NextRequest } from "next/server";
import { z } from "zod";
import { body, checked, galleryJson, galleryRoute } from "@/lib/galleries/http";
import {
  listPresets,
  presetInput,
  savePreset,
  PRESETS_TABLE,
} from "@/lib/galleries/presets";
import { uuid, GalleryError } from "@/lib/galleries/security";
export function GET(req: NextRequest) {
  return galleryRoute(req, true, async (db) =>
    galleryJson({ presets: await listPresets(db) }),
  );
}
export function POST(req: NextRequest) {
  return galleryRoute(req, true, async (db) =>
    galleryJson({ preset: await savePreset(db, await body(req, presetInput)) }),
  );
}
export function DELETE(req: NextRequest) {
  return galleryRoute(req, true, async (db) => {
    const input = await body(
      req,
      z.object({ id: uuid, confirmation: z.string() }).strict(),
    );
    const row = checked(
      await db
        .from(PRESETS_TABLE)
        .select("name")
        .eq("id", input.id)
        .maybeSingle(),
    );
    if (!row || row.name !== input.confirmation)
      throw new GalleryError("Type the preset name to confirm.");
    checked(await db.from(PRESETS_TABLE).delete().eq("id", input.id));
    return galleryJson({ ok: true });
  });
}
