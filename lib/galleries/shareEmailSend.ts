import type { SupabaseClient } from "@supabase/supabase-js";
import { getValidTokens, type GmailTokens } from "@/lib/gmailTokens";
import { isPracticeInbox } from "@/lib/practice/constants";
import { GalleryError } from "./security";
import { checked } from "./http";
import { activity } from "./store";
import { EMAIL_SHARES_TABLE, type GalleryEmailShare } from "./shareEmailStore";
const SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
export async function galleryEmailTokens(
  to: string,
  practice: boolean,
): Promise<GmailTokens> {
  const tokens = await getValidTokens();
  if (!tokens)
    throw new GalleryError(
      "Connect Gmail in the CRM before sending your gallery.",
      409,
    );
  if (practice && !isPracticeInbox(to, tokens.email))
    throw new GalleryError(
      "Practice galleries can only be emailed to your connected Gmail inbox.",
      403,
    );
  if (
    process.env.VERCEL_ENV !== "production" &&
    process.env.INVOICE_EMAILS_LIVE !== "true" &&
    !isPracticeInbox(to, tokens.email)
  )
    throw new GalleryError(
      "Outside production, galleries can only be emailed to your own connected inbox.",
      403,
    );
  return tokens;
}
async function outcome(
  db: SupabaseClient,
  id: string,
  state: "failed" | "uncertain" | "sent",
  messageId?: string,
) {
  checked(
    await db
      .from(EMAIL_SHARES_TABLE)
      .update({
        status: state,
        ...(messageId
          ? { gmail_message_id: messageId, sent_at: new Date().toISOString() }
          : {}),
      })
      .eq("id", id)
      .eq("status", "sending"),
  );
}
export async function deliverGalleryEmail(
  db: SupabaseClient,
  email: GalleryEmailShare,
  raw: string,
  tokens: GmailTokens,
) {
  try {
    const response = await fetch(SEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokens.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw }),
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok && response.status < 500 && response.status !== 408) {
      await outcome(db, email.id, "failed");
      throw new GalleryError(
        `Gmail rejected the email (${response.status}). You can retry this email.`,
        502,
      );
    }
    if (!response.ok)
      throw new Error(`Gmail outcome unconfirmed (${response.status})`);
    const result = await response.json();
    if (typeof result.id !== "string" || !result.id)
      throw new Error("Gmail returned no message identifier");
    await outcome(db, email.id, "sent", result.id);
  } catch (error) {
    if (error instanceof GalleryError) throw error;
    console.error(
      "[gallery email] send outcome uncertain",
      error instanceof Error ? error.message : "Request failed",
    );
    await outcome(db, email.id, "uncertain");
    throw new GalleryError(
      "The send result could not be confirmed. Check Gmail Sent before preparing another email; this email will not be sent again automatically.",
      502,
    );
  }
  try {
    await activity(db, email.gallery_id, "gallery_email_sent", {
      email_id: email.id,
      recipient: email.recipient,
    });
  } catch (error) {
    console.error(
      "[gallery email] could not record activity",
      error instanceof Error ? error.message : "Activity failed",
    );
  }
  return { outcome: "sent", recipient: email.recipient };
}
