import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { checked } from "./http";
import { GalleryError, uuid } from "./security";
import { presetSettingsSchema } from "./settings";
import { materializePreset } from "./presetSettings";
import { BUILTIN_PRESETS, type GalleryPreset } from "./presetCatalog";
export const PRESETS_TABLE = "gallery_presets";
export const presetInput = z
  .object({
    id: uuid.optional(),
    name: z.string().trim().min(1).max(100),
    settings: presetSettingsSchema,
    is_default: z.boolean().default(false),
  })
  .strict();
export async function listPresets(
  db: SupabaseClient,
): Promise<GalleryPreset[]> {
  const saved = checked(
    await db.from(PRESETS_TABLE).select("*").order("name"),
  ) as GalleryPreset[];
  return [
    ...BUILTIN_PRESETS,
    ...saved.map((row) => ({
      ...row,
      settings: presetSettingsSchema.parse(row.settings),
    })),
  ];
}
export async function resolvePreset(db: SupabaseClient, id?: string) {
  if (id === "none") return null;
  const rows = await listPresets(db);
  const preset = id
    ? rows.find((p) => p.id === id)
    : rows.find((p) => p.is_default);
  if (id && !preset) throw new GalleryError("Preset not found.", 404);
  return preset ? materializePreset(preset.settings) : null;
}
export async function savePreset(
  db: SupabaseClient,
  raw: z.infer<typeof presetInput>,
) {
  const parsed = presetInput.parse(raw);
  const settings = {
    ...parsed.settings,
    proofing: { ...parsed.settings.proofing, deadline: null },
  };
  return checked(
    await db.rpc("gallery_save_preset", {
      p_id: raw.id ?? crypto.randomUUID(),
      p_name: raw.name,
      p_settings: settings,
      p_default: raw.is_default,
    }),
  );
}
