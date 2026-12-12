import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabaseServer";

const page = z.object({
  userId: z.string().regex(/^user_\d{13}_[a-z0-9]{1,9}$/),
  referrer: z.enum(["direct", "instagram", "tiktok", "google", "twitter", "facebook", "youtube", "other"]),
  device: z.enum(["mobile", "tablet", "desktop"]),
});
const click = page.extend({ linkId: z.number().int().positive() });

export async function recordLink(request: Request, table: "link_views" | "link_clicks") {
  const done = new Response(null, { status: 204 });
  if (Number(request.headers.get("content-length")) > 1024) return done;
  try {
    const parsed = (table === "link_views" ? page : click).safeParse(await request.json());
    if (!parsed.success) return done;
    const event = parsed.data;
    const { error } = await createSupabaseServerClient().from(table).insert({
      user_id: event.userId, referrer: event.referrer, device: event.device,
      ...("linkId" in event ? { link_id: event.linkId } : {}),
    });
    if (error) console.error("[links] Failed to store analytics");
  } catch {
    console.warn("[links] Could not process event");
  }
  return done;
}
