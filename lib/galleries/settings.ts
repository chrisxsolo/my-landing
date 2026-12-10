import { z } from "zod";
import { expirationPolicySchema } from "./expiration";
export const designSchema = z
  .object({
    cover_style: z
      .enum(["fullscreen", "editorial", "split", "minimal", "none"])
      .default("fullscreen"),
    focal_x: z.number().min(0).max(100).default(50),
    focal_y: z.number().min(0).max(100).default(50),
    title_align: z.enum(["left", "center", "right"]).default("center"),
    typography: z.enum(["serif", "sans"]).default("serif"),
    overlay_opacity: z.number().min(0).max(0.8).default(0.2),
    text_tone: z.enum(["light", "dark"]).default("light"),
    cover_height: z.enum(["full", "large", "medium"]).default("large"),
    layout: z
      .enum(["masonry", "justified", "editorial", "uniform"])
      .default("masonry"),
    spacing: z.enum(["small", "medium", "large"]).default("medium"),
    thumbnail_size: z.enum(["small", "medium", "large"]).default("medium"),
    desktop_columns: z.number().int().min(2).max(6).default(3),
    mobile_columns: z.union([z.literal(1), z.literal(2)]).default(2),
    background: z.enum(["white", "warm", "dark"]).default("white"),
    navigation: z.enum(["sticky", "static"]).default("sticky"),
  })
  .strict();
export const proofingSchema = z
  .object({
    favorites_enabled: z.boolean().default(true),
    enabled: z.boolean().default(false),
    notes_enabled: z.boolean().default(true),
    selection_mode: z
      .enum(["unlimited", "maximum", "exact"])
      .default("unlimited"),
    selection_limit: z
      .number()
      .int()
      .min(1)
      .max(10000)
      .nullable()
      .default(null),
    deadline: z.iso.datetime({ offset: true }).nullable().default(null),
    allow_changes_after_submission: z.boolean().default(false),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.selection_mode !== "unlimited" && value.selection_limit === null)
      ctx.addIssue({
        code: "custom",
        path: ["selection_limit"],
        message: "Enter the selection limit.",
      });
    if (value.enabled && !value.favorites_enabled)
      ctx.addIssue({
        code: "custom",
        path: ["favorites_enabled"],
        message: "Enable favorites to use proofing.",
      });
  });
export type GalleryDesign = z.infer<typeof designSchema>;
export type ProofingSettings = z.infer<typeof proofingSchema>;
export const presetSettingsSchema = z
  .object({
    design: designSchema,
    proofing: proofingSchema,
    privacy: z
      .enum(["client_only", "unlisted", "public"])
      .default("client_only"),
    expiration_policy: expirationPolicySchema.default("never"),
    require_download_email: z.boolean().default(false),
    downloads_enabled: z.boolean(),
    individual_downloads: z.boolean(),
    gallery_downloads: z.boolean(),
    original_downloads: z.boolean(),
    web_downloads: z.boolean(),
  })
  .strict();
export type PresetSettings = z.infer<typeof presetSettingsSchema>;
