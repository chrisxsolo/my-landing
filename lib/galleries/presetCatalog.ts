import { designSchema, proofingSchema, type PresetSettings } from "./settings";
export interface GalleryPreset {
  id: string;
  name: string;
  settings: PresetSettings;
  is_default: boolean;
  builtin?: boolean;
}
const defaults: PresetSettings = {
  design: designSchema.parse({}),
  proofing: proofingSchema.parse({}),
  privacy: "client_only",
  expiration_policy: "never",
  require_download_email: false,
  downloads_enabled: true,
  individual_downloads: true,
  gallery_downloads: true,
  original_downloads: true,
  web_downloads: true,
};
export const BUILTIN_PRESETS: GalleryPreset[] = [
  {
    id: "graduation",
    name: "Graduation",
    settings: {
      ...defaults,
      design: designSchema.parse({ cover_style: "split", layout: "masonry" }),
    },
    is_default: false,
    builtin: true,
  },
  {
    id: "couples",
    name: "Couples",
    settings: {
      ...defaults,
      design: designSchema.parse({
        cover_style: "editorial",
        background: "warm",
        layout: "editorial",
      }),
    },
    is_default: false,
    builtin: true,
  },
  {
    id: "weddings",
    name: "Weddings",
    settings: {
      ...defaults,
      design: designSchema.parse({
        cover_style: "fullscreen",
        layout: "justified",
        spacing: "large",
      }),
    },
    is_default: false,
    builtin: true,
  },
  {
    id: "private",
    name: "Private delivery",
    settings: {
      ...defaults,
      privacy: "client_only",
      require_download_email: true,
    },
    is_default: false,
    builtin: true,
  },
  {
    id: "signature",
    name: "Standard client delivery",
    settings: defaults,
    is_default: false,
    builtin: true,
  },
  {
    id: "editorial",
    name: "Editorial story",
    settings: {
      ...defaults,
      design: designSchema.parse({
        cover_style: "editorial",
        background: "warm",
        layout: "editorial",
        spacing: "large",
        text_tone: "dark",
      }),
    },
    is_default: false,
    builtin: true,
  },
  {
    id: "minimal",
    name: "Quiet collection",
    settings: {
      ...defaults,
      design: designSchema.parse({
        cover_style: "minimal",
        typography: "sans",
        layout: "justified",
        text_tone: "dark",
      }),
    },
    is_default: false,
    builtin: true,
  },
  {
    id: "proofing",
    name: "Proofing · choose 30",
    settings: {
      ...defaults,
      downloads_enabled: false,
      proofing: proofingSchema.parse({
        enabled: true,
        selection_mode: "exact",
        selection_limit: 30,
      }),
    },
    is_default: false,
    builtin: true,
  },
];
