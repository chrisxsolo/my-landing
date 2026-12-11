import { NextRequest, NextResponse } from "next/server";
import { adminInvoiceRoute, parseInvoiceBody } from "@/lib/invoices/http";
import { siteOriginFor } from "@/lib/invoices/origin";
import { policyInput } from "@/lib/followups/types";
import { loadPolicies, savePolicy } from "@/lib/followups/store";
import { previewFollowups } from "@/lib/followups/service";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
export async function GET(req: NextRequest) {
  return adminInvoiceRoute(req, async context => NextResponse.json(
    await previewFollowups({ ...context, origin: siteOriginFor(req) }), { headers: { "Cache-Control": "private, no-store" } },
  ));
}
export async function PATCH(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db }) => {
    const input = await parseInvoiceBody(req, policyInput);
    await savePolicy(db, input);
    return NextResponse.json({ policies: await loadPolicies(db) });
  });
}
