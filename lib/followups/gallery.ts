import { z } from "zod";
import type { EmailContext } from "../invoices/emailSend";
import { deliverThroughGmail, gmailTokensFor } from "../invoices/emailSend";
import { documentEmailShell, emailButton, emailParagraphs, escapeHtml } from "../clientDocumentEmail";
import { deliveryBusiness } from "../galleries/deliveryMessage";
import { GALLERY_TABLES } from "../galleries/constants";
import { requireGallery } from "../galleries/store";
import { EMAIL_SHARES_TABLE } from "../galleries/shareEmailStore";
import { checked } from "./store";
import { FAVORITE_TABLES } from "../galleries/proofing/types";
const DOWNLOAD_EVENTS = ["individual_download_requested", "gallery_download_requested"];

export async function galleryFollowup(context: EmailContext, id: string) {
  const { db } = context;
  const gallery = await requireGallery(db, id);
  const [lists, downloads, shares] = await Promise.all([
    db.from(FAVORITE_TABLES.lists).select("id").eq("gallery_id", id).in("status", ["submitted", "reviewed"]).limit(1),
    db.from(GALLERY_TABLES.activity).select("id").eq("gallery_id", id).in("event", DOWNLOAD_EVENTS).eq("details->>admin", "false").limit(1),
    db.from(EMAIL_SHARES_TABLE).select("id").eq("gallery_id", id).eq("status", "sent").eq("recipient", gallery.client_email).eq("access_version", gallery.access_version).limit(1),
  ]);
  const completedSelection = (checked(lists) ?? []).length > 0;
  const downloaded = (checked(downloads) ?? []).length > 0;
  const invited = (checked(shares) ?? []).length > 0;
  const problems = [
    ...(gallery.is_practice !== false ? ["Practice galleries are excluded."] : []),
    ...(gallery.status !== "published" || gallery.deleted_at || gallery.purging_at ? ["The gallery is not available."] : []),
    ...(!gallery.expires_at || Date.parse(gallery.expires_at) <= Date.now() ? ["The gallery has no upcoming expiration."] : []),
    ...(!z.email().safeParse(gallery.client_email).success ? ["Add a usable client email."] : []),
    ...(!invited ? ["Send the current gallery invitation before scheduling reminders."] : []),
    ...(gallery.proofing?.enabled ? (completedSelection ? ["Selections have been submitted."] : []) : (downloaded ? ["The client has already requested a download."] : [])),
    ...(!gallery.proofing?.enabled && !gallery.downloads_enabled ? ["Gallery downloads are disabled."] : []),
  ];
  return { gallery, problems };
}

export async function sendGalleryFollowup(context: EmailContext, id: string, guard: () => Promise<void>) {
  const current = await galleryFollowup(context, id);
  if (current.problems.length) throw new Error(current.problems[0]);
  const { gallery } = current;
  const business = await deliveryBusiness(context.db);
  const tokens = await gmailTokensFor(context, gallery.client_email);
  const link = new URL(`/gallery/${encodeURIComponent(gallery.slug)}`, context.origin).href;
  const expiry = new Date(gallery.expires_at!).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", dateStyle: "long" });
  const action = gallery.proofing?.enabled ? "submit your selections" : "download your photographs";
  const message = `Your gallery is available until ${expiry}. Please ${action} before it expires. Use the access details from your gallery invitation.`;
  const email = {
    to: gallery.client_email, subject: `Your gallery expires soon: ${gallery.title}`.replace(/[\r\n]/g, " "),
    text: `${business.name}\n\n${gallery.title}\n\n${message}\n\n${link}`,
    html: documentEmailShell(business.name, escapeHtml(gallery.title), `<tr><td>${emailParagraphs(message)}</td></tr>${emailButton("Open gallery", link)}`, business.email),
  };
  await guard();
  const latest = await galleryFollowup(context, id);
  if (latest.problems.length || latest.gallery.updated_at !== gallery.updated_at) throw new Error(latest.problems[0] ?? "The gallery changed during delivery preparation.");
  const messageId = await deliverThroughGmail(context, tokens, email, business.name);
  if (!messageId) throw new Error("Gmail did not confirm delivery. Check Gmail Sent before sending again.");
}
