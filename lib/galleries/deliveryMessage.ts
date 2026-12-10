import type { SupabaseClient } from "@supabase/supabase-js";
import {
  documentEmailShell,
  emailButton,
  emailParagraphs,
  escapeHtml,
} from "@/lib/clientDocumentEmail";
import { sanitizeHeader } from "@/lib/gmailMime";
import { C } from "@/lib/colors";
import { INVOICE_SETTINGS_TABLE } from "@/lib/invoices/constants";
import { checked } from "./http";
import { galleryCover } from "./media";
import { getGalleryStorage } from "./storage";
import type { Gallery } from "./types";
import type { DeliveryDraft } from "./delivery";
export interface CoverAttachment {
  content: Buffer;
  mime: string;
}
export async function deliveryBusiness(db: SupabaseClient) {
  const row = checked(
    await db
      .from(INVOICE_SETTINGS_TABLE)
      .select("business_name,contact_email,contact_phone")
      .limit(1)
      .maybeSingle(),
  );
  return {
    name: row?.business_name || "SoloXSnaps",
    email: row?.contact_email || "",
    phone: row?.contact_phone || "",
  };
}
export async function readDeliveryCover(
  db: SupabaseClient,
  gallery: Gallery,
  include: boolean,
): Promise<CoverAttachment | null> {
  if (!include) return null;
  const photo = await galleryCover(db, gallery);
  if (!photo) return null;
  const item = photo.derivatives.preview;
  if (
    photo.status !== "ready" ||
    photo.hidden ||
    !item ||
    item.bytes > 3 * 1024 * 1024
  )
    return null;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of await getGalleryStorage().get(item.key)) {
    size += chunk.length;
    if (size > 3 * 1024 * 1024)
      throw new Error("Delivery cover exceeds the preview limit");
    chunks.push(Buffer.from(chunk));
  }
  return { content: Buffer.concat(chunks), mime: "image/webp" };
}
export function renderDelivery(
  gallery: Gallery,
  draft: DeliveryDraft,
  origin: string,
  business: { name: string; email: string; phone: string },
  coverUrl?: string,
  signature?: { html: string; text: string } | null,
) {
  const link = new URL(draft.access_path, origin).href;
  const expiry = gallery.expires_at
    ? `The gallery is available until ${new Date(gallery.expires_at).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles" })}.`
    : "Your gallery has no scheduled expiration.";
  const access = `Use your private invitation link below. The invitation expires ${new Date(draft.link_expires_at).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles" })}. Keep it for your own use.`;
  const canDownload =
    gallery.downloads_enabled &&
    (gallery.original_downloads || gallery.web_downloads) &&
    (gallery.individual_downloads || gallery.gallery_downloads);
  const downloads = canDownload
    ? `Use Download in the gallery to save ${gallery.original_downloads && gallery.web_downloads ? "original or web-size" : gallery.original_downloads ? "original" : "web-size"} photographs.${gallery.download_pin_hash ? " Your download PIN will be provided separately." : ""} On a phone, downloads are saved to Files or Downloads. Extract ZIP files before saving photos to your library.`
    : "Downloads are currently disabled for this gallery.";
  const footer = draft.include_signature
    ? signature?.text ||
      [business.name, business.email, business.phone].filter(Boolean).join("\n")
    : "";
  const text = [draft.message, access, link, downloads, expiry, footer]
    .filter(Boolean)
    .join("\n\n");
  const cover = coverUrl
    ? `<tr><td><img src="${escapeHtml(coverUrl)}" alt="Gallery cover" width="600" style="display:block;width:100%;height:auto"></td></tr>`
    : "";
  const content = `${cover}<tr><td style="padding:30px;">${emailParagraphs(draft.message)}${emailParagraphs(access)}${emailParagraphs(downloads)}${emailParagraphs(expiry)}</td></tr>${emailButton("View your gallery", link)}${draft.include_signature && signature ? `<tr><td style="padding:20px 30px">${signature.html}</td></tr>` : ""}`;
  const notice = gallery.is_practice
    ? `<tr><td style="padding:12px;color:${C.document.accent}">Practice gallery · draft only</td></tr>`
    : "";
  return {
    text,
    html: documentEmailShell(
      business.name,
      escapeHtml(gallery.title),
      content,
      draft.include_signature
        ? `${business.email} ${business.phone}`.trim()
        : "",
      notice,
    ),
  };
}
export function deliveryMime(
  from: string,
  draft: Pick<DeliveryDraft, "recipient" | "subject">,
  content: { text: string; html: string },
  cover: CoverAttachment | null,
) {
  const outer = `sx_related_${crypto.randomUUID()}`,
    inner = `sx_alternative_${crypto.randomUUID()}`;
  const encode = (s: string | Buffer) =>
    Buffer.from(s)
      .toString("base64")
      .match(/.{1,76}/g)
      ?.join("\r\n") ?? "";
  const lines = [
    `From: ${sanitizeHeader(from)}`,
    `To: ${sanitizeHeader(draft.recipient)}`,
    `Subject: =?UTF-8?B?${Buffer.from(draft.subject).toString("base64")}?=`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/related; boundary="${outer}"`,
    "",
    `--${outer}`,
    `Content-Type: multipart/alternative; boundary="${inner}"`,
    "",
  ];
  for (const [type, value] of [
    ["text/plain", content.text],
    ["text/html", content.html],
  ])
    lines.push(
      `--${inner}`,
      `Content-Type: ${type}; charset=UTF-8`,
      "Content-Transfer-Encoding: base64",
      "",
      encode(value),
    );
  lines.push(`--${inner}--`);
  if (cover)
    lines.push(
      `--${outer}`,
      `Content-Type: ${cover.mime}`,
      "Content-ID: <gallery-cover>",
      "Content-Disposition: inline; filename=gallery-cover.webp",
      "Content-Transfer-Encoding: base64",
      "",
      encode(cover.content),
    );
  lines.push(`--${outer}--`, "");
  return lines.join("\r\n");
}
