import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminInvoiceRoute, parseInvoiceBody } from "@/lib/invoices/http";
import { bundleSchema, reviewSchema } from "@/lib/bookingBundles/schema";
import { buildBundleReview } from "@/lib/bookingBundles/review";
import { prepareBundle } from "@/lib/bookingBundles/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const inputSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("review"), bundle: bundleSchema, inquiry_id: z.number().int().positive(), client_session_id: z.string().uuid().nullable().default(null) }),
  z.strictObject({ action: z.literal("prepare"), review: reviewSchema, request_id: z.string().uuid(), reviewed: z.literal(true) }),
]);
export function POST(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db, today }) => {
    const input = await parseInvoiceBody(req, inputSchema);
    const data = input.action === "review" ? await buildBundleReview(db, input.bundle, input.inquiry_id, today, input.client_session_id)
      : await prepareBundle(db, input.review, input.request_id);
    return NextResponse.json(data);
  });
}
