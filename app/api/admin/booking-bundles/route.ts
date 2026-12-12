import { portalSchedule } from "@/lib/portalSchedule";
import { pacificDay } from "@/lib/pacific";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { adminInvoiceRoute, parseInvoiceBody } from "@/lib/invoices/http";
import { listTemplates } from "@/lib/contracts/templates";
import { listPresets } from "@/lib/galleries/presets";
import { BUNDLE_PACKAGES } from "@/lib/bookingBundles/catalog";
import { bundleSchema } from "@/lib/bookingBundles/schema";
import { checked, listBundles, listPreparations, saveBundle } from "@/lib/bookingBundles/store";

export const dynamic = "force-dynamic";
export function GET(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db }) => {
    const [bundles, templates, galleries, inquiries, preparations, sessions] = await Promise.all([
      listBundles(db), listTemplates(db), listPresets(db),
      db.from("inquiries").select("id,name,email,session_date,session_type").order("created_at", { ascending: false }).limit(500),
      listPreparations(db),
      db.from("client_sessions").select("id,client_name,client_email,session_date,session_day,session_type").order("created_at", { ascending: false }).limit(500),
    ]);
    const options = (checked(sessions) ?? []).map(row => ({ ...row, session_date: pacificDay(portalSchedule(row)) || null }));
    return NextResponse.json({ bundles, templates: templates.filter((t) => !t.archived_at), galleries, inquiries: checked(inquiries), sessions: options, preparations, packages: BUNDLE_PACKAGES }, { headers: { "Cache-Control": "private, no-store" } });
  });
}
const saveSchema = z.strictObject({ bundle: bundleSchema, id: z.string().uuid().optional(), expected_revision: z.number().int().positive().optional() })
  .refine((v) => !v.id || Boolean(v.expected_revision), "Reload this bundle before saving.");
export function POST(req: NextRequest) {
  return adminInvoiceRoute(req, async ({ db }) => {
    const input = await parseInvoiceBody(req, saveSchema);
    return NextResponse.json(await saveBundle(db, input.bundle, input.id, input.expected_revision));
  });
}
