import { expirationFromPolicy, type ExpirationPolicy } from "./expiration";
import {
  designSchema,
  proofingSchema,
  presetSettingsSchema,
  type PresetSettings,
} from "./settings";
import type { AdminGallery } from "./types";

export function materializePreset(settings: PresetSettings, now = new Date()) {
  const { expiration_policy, ...fields } = presetSettingsSchema.parse(settings);
  return {
    ...fields,
    proofing: { ...fields.proofing, deadline: null },
    expires_at: expirationFromPolicy(expiration_policy, now),
  };
}

/** Explicit allowlist: a preset must never contain identity, secrets or absolute dates. */
export function settingsFromGallery(
  gallery: AdminGallery,
  expiration_policy: ExpirationPolicy,
): PresetSettings {
  return presetSettingsSchema.parse({
    design: designSchema.parse(gallery.design ?? {}),
    proofing: {
      ...proofingSchema.parse(gallery.proofing ?? {}),
      deadline: null,
    },
    privacy: gallery.privacy === "password" ? "client_only" : gallery.privacy,
    expiration_policy,
    downloads_enabled: gallery.downloads_enabled,
    individual_downloads: gallery.individual_downloads,
    gallery_downloads: gallery.gallery_downloads,
    original_downloads: gallery.original_downloads,
    web_downloads: gallery.web_downloads,
    require_download_email: gallery.require_download_email,
  });
}
