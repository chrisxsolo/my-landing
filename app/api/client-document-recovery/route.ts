import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { recoverClientDocument } from "@/lib/clientDocumentRecovery";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { siteOriginFor } from "@/lib/invoices/origin";
import { rateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";
const requestSchema = z.object({ scope: z.enum(["invoice", "contract"]), token: z.string().regex(/^[A-Za-z0-9_-]{44}$/) }).strict();
const ACK = { message: "If this link can be renewed, a fresh link will be sent to the email address on your document. Check your inbox or contact the studio." };

export async function POST(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin) return NextResponse.json({ error: "Open the document page to request a new link." }, { status: 403 });
  const limit = rateLimit(`document-recovery:${req.headers.get("x-forwarded-for")?.split(",")[0] || "unknown"}`, 5, 60_000);
  if (!limit.ok) return NextResponse.json({ error: "Please wait before trying again." }, { status: 429 });
  const input = requestSchema.safeParse(await req.json().catch(() => null));
  if (!input.success) return NextResponse.json(ACK);
  try {
    await recoverClientDocument(createSupabaseServerClient(), input.data.scope, input.data.token, siteOriginFor(req));
    return NextResponse.json(ACK, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[document-recovery] request failed", error instanceof Error ? error.name : "Error");
    return NextResponse.json({ error: "The fresh-link request could not be completed. Please contact the studio." }, { status: 503 });
  }
}
