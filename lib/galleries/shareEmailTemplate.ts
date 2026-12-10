import { C } from "@/lib/colors";
import { emailParagraphs, escapeHtml } from "@/lib/clientDocumentEmail";
import type { Gallery } from "./types";
const D = C.document;
export function renderGalleryShareEmail(
  gallery: Gallery,
  email: { message: string; password: string },
  origin: string,
  business: { name: string; email: string; phone: string },
  coverUrl?: string,
) {
  const link = new URL(`/gallery/${gallery.slug}`, origin).href;
  const instructions =
    "Enter this collection password to open your gallery. You can copy and paste it directly from this email.";
  const favorites =
    gallery.proofing?.favorites_enabled !== false
      ? "Tap the heart on a photograph to save your favorites."
      : "";
  const downloads =
    gallery.downloads_enabled &&
    (gallery.original_downloads || gallery.web_downloads) &&
    (gallery.individual_downloads || gallery.gallery_downloads)
      ? "Use Download in the gallery to save your photographs."
      : "";
  const expiry = gallery.expires_at
    ? `Available until ${new Date(gallery.expires_at).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "long" })}.`
    : "";
  const text = [
    business.name,
    gallery.title,
    email.message,
    link,
    instructions,
    `Collection password: ${email.password}`,
    favorites,
    downloads,
    expiry,
    "Please keep this link and password private.",
    business.email,
    business.phone,
  ]
    .filter(Boolean)
    .join("\n\n");
  const cover = coverUrl
    ? `<tr><td><a href="${escapeHtml(link)}"><img src="${escapeHtml(coverUrl)}" alt="Your gallery cover" width="600" style="display:block;width:100%;height:auto;border:0"></a></td></tr>`
    : "";
  const html = `<!doctype html><html><body style="margin:0;background:${D.page};color:${D.ink};font-family:Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;">Your photographs are ready. Your private gallery and collection password are inside.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:40px 12px;background:${D.page};"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:${D.panel};">
<tr><td align="center" style="padding:36px 24px;font-size:12px;letter-spacing:5px;text-transform:uppercase;">${escapeHtml(business.name)}</td></tr>
${cover}
<tr><td align="center" style="padding:40px 28px 12px;"><p style="font-size:10px;letter-spacing:3px;text-transform:uppercase;color:${D.inkFaint};">Your collection is ready</p><h1 style="font-family:Georgia,serif;font-size:34px;line-height:1.25;font-weight:400;margin:22px 0;">${escapeHtml(gallery.title)}</h1></td></tr>
<tr><td style="padding:12px 36px 0;">${emailParagraphs(email.message)}</td></tr>
<tr><td align="center" style="padding:12px 28px 30px;"><a href="${escapeHtml(link)}" style="display:inline-block;background:${D.dark};color:${C.white};padding:19px 32px;text-decoration:none;font-size:11px;letter-spacing:2px;text-transform:uppercase;">View your gallery</a></td></tr>
<tr><td align="center" style="padding:0 28px 32px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${D.inset};"><tr><td align="center" style="padding:26px 20px;"><p style="font-size:10px;letter-spacing:2px;text-transform:uppercase;margin:0 0 14px;">Collection password</p><code style="font-family:Consolas,monospace;font-size:25px;letter-spacing:2px;color:${D.ink};user-select:all;">${escapeHtml(email.password)}</code><p style="font-size:12px;line-height:1.7;color:${D.inkSoft};margin:16px 0 0;">${instructions}</p></td></tr></table></td></tr>
<tr><td align="center" style="padding:0 36px 32px;font-size:13px;line-height:1.8;color:${D.inkSoft};">${[favorites, downloads, expiry].filter(Boolean).map(escapeHtml).join("<br>")}</td></tr>
<tr><td align="center" style="border-top:1px solid ${D.border};padding:28px;font-size:11px;line-height:1.9;color:${D.inkFaint};">Please keep this link and password private.<br>${escapeHtml(business.name)}<br>${escapeHtml(business.email)}${business.phone ? `<br>${escapeHtml(business.phone)}` : ""}${gallery.is_practice ? "<br>Practice gallery" : ""}</td></tr>
</table></td></tr></table></body></html>`;
  return { html, text };
}
