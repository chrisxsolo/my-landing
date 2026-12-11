import { NextRequest, NextResponse } from "next/server";
import { resolveBookingInvoice } from "@/lib/bookingJourney/access";
import { answersSchema } from "@/lib/bookingBundles/schema";
import { submitQuestionnaire } from "@/lib/bookingBundles/preparation";
import { InvoiceError } from "@/lib/invoices/errors";
import { clientAddress, isPhotographer, isSameOriginJsonRequest, PRIVATE_DOCUMENT_HEADERS } from "@/lib/invoices/publicAccess";
import { rateLimit } from "@/lib/rateLimit";
import { createSupabaseServerClient } from "@/lib/supabaseServer";

export const dynamic = "force-dynamic";
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: PRIVATE_DOCUMENT_HEADERS });
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  if (!isSameOriginJsonRequest(req.headers, req.nextUrl.host)) return reply({ error: "Not found." }, 404);
  if (isPhotographer(req.cookies)) return reply({ error: "Photographer preview cannot submit client answers." }, 403);
  if (!rateLimit(`booking-questionnaire:${clientAddress(req.headers)}`, 12, 600_000).ok) return reply({ error: "Please wait a few minutes before trying again." }, 429);
  try {
    const text = await req.text();
    if (text.length > 70_000) return reply({ error: "Your answers are too long." }, 413);
    const parsed = answersSchema.safeParse(JSON.parse(text));
    if (!parsed.success) return reply({ error: "Check your answers and try again." }, 400);
    const db = createSupabaseServerClient();
    const link = await resolveBookingInvoice(db, (await params).token, false);
    if (link.access === "denied") return reply({ error: "Not found." }, 404);
    if (link.access === "expired") return reply({ error: "This link expired. Ask the studio for a fresh link." }, 410);
    const invoice = link.record.invoice;
    if (invoice.status !== "sent" || invoice.is_practice) return reply({ error: "Not found." }, 404);
    const preparation = await submitQuestionnaire(db, invoice.id, invoice.link_version, parsed.data.expected_revision, parsed.data.answers);
    return reply({ preparation });
  } catch (error) {
    if (error instanceof SyntaxError) return reply({ error: "The answers were not understood." }, 400);
    if (error instanceof InvoiceError) return reply({ error: error.message }, error.status);
    console.error("[booking-questionnaire] submission failed:", error instanceof Error ? error.message : "unknown error");
    return reply({ error: "Your answers could not be saved. Please try again." }, 500);
  }
}
