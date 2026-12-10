import { vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Gallery } from "@/lib/galleries/types";
import type { DeliveryDraft } from "@/lib/galleries/delivery";

export const gallery = {
  id: "gallery-1",
  title: '<img src=x onerror="bad()">',
  slug: "private-portraits",
  status: "published",
  access_version: 2,
  expires_at: null,
  is_practice: false,
  cover_photo_id: "photo-1",
  downloads_enabled: true,
  original_downloads: true,
  web_downloads: true,
  individual_downloads: true,
  gallery_downloads: true,
  download_pin_hash: "private-hash",
} as Gallery;
export const draft: DeliveryDraft = {
  id: "draft-1",
  gallery_id: gallery.id,
  recipient: "client@example.invalid",
  subject: "Your photos — ready",
  message: 'Hello <Alex> & family.\n\n<script>alert("x")</script>',
  include_cover: true,
  include_signature: true,
  access_path: "/gallery/private-portraits#access=private-token",
  access_version: 2,
  link_expires_at: "2099-01-01T00:00:00Z",
  gmail_draft_id: null,
  gmail_message_id: null,
  gmail_state: "not_created",
  revision: 1,
  created_at: "2026-01-01",
  updated_at: "2026-01-01",
};
export const business = {
  name: "SoloXSnaps",
  email: "studio@example.invalid",
  phone: "555-0100",
};
export function fakeDb(claimed = true) {
  const writes: Record<string, unknown>[] = [];
  const from = vi.fn((table: string) => {
    const query = {
      select: vi.fn(() => query),
      limit: vi.fn(() => query),
      eq: vi.fn(() => query),
      update: vi.fn((value: Record<string, unknown>) => {
        writes.push(value);
        return query;
      }),
      maybeSingle: vi.fn(async () => ({
        data:
          table === "invoice_settings"
            ? {
                business_name: business.name,
                contact_email: business.email,
                contact_phone: business.phone,
              }
            : claimed
              ? { id: draft.id }
              : null,
        error: null,
      })),
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: null, error: null }).then(resolve),
    };
    return query;
  });
  return { db: { from } as unknown as SupabaseClient, writes, from };
}
export function mimeParts(mime: string) {
  return mime
    .split("Content-Transfer-Encoding: base64\r\n\r\n")
    .slice(1)
    .map((part) => Buffer.from(part.split("\r\n--")[0], "base64"));
}
export function editable() {
  return {
    recipient: draft.recipient,
    subject: draft.subject,
    message: draft.message,
    include_cover: true,
    include_signature: true,
  };
}
