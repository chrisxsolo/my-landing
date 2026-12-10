import { z } from "zod";
import { galleryInput, uuid } from "./security";
import { designSchema, proofingSchema } from "./settings";
const fields = galleryInput.shape;
// Creation defaults must never run for PATCH. Zod 4 applies inner defaults even
// through optional(), so .partial() on the creation schema is unsafe.
export const galleryUpdate = z
  .object({
    design: designSchema,
    proofing: proofingSchema,
    title: fields.title,
    slug: fields.slug,
    client_name: fields.client_name.removeDefault(),
    client_email: fields.client_email.removeDefault(),
    session_date: fields.session_date.removeDefault(),
    location: fields.location.removeDefault(),
    category: fields.category.removeDefault(),
    welcome_message: fields.welcome_message.removeDefault(),
    privacy: fields.privacy.removeDefault(),
    password: fields.password,
    download_pin: fields.download_pin,
    expires_at: fields.expires_at.removeDefault(),
    downloads_enabled: fields.downloads_enabled.removeDefault(),
    individual_downloads: fields.individual_downloads.removeDefault(),
    gallery_downloads: fields.gallery_downloads.removeDefault(),
    original_downloads: fields.original_downloads.removeDefault(),
    web_downloads: fields.web_downloads.removeDefault(),
    require_download_email: fields.require_download_email.removeDefault(),
    clear_password: z.boolean(),
    clear_download_pin: z.boolean(),
    cover_photo_id: uuid.nullable(),
  })
  .partial()
  .strict();
