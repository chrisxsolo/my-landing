import { businessDate } from "@/lib/pacific";
import { NextRequest } from "next/server";
import { z } from "zod";
import { body, checked, galleryJson, galleryRoute } from "@/lib/galleries/http";
import {
  storageReport,
  storageSettingsSchema,
  STORAGE_SETTINGS,
  STORAGE_SNAPSHOTS,
} from "@/lib/galleries/reporting";
export function GET(req: NextRequest) {
  return galleryRoute(req, true, async (db) =>
    galleryJson(
      await storageReport(
        db,
        req.nextUrl.searchParams.get("practice") === "true",
      ),
    ),
  );
}
export function PUT(req: NextRequest) {
  return galleryRoute(req, true, async (db) => {
    const input = await body(req, storageSettingsSchema);
    checked(await db.from(STORAGE_SETTINGS).upsert({ id: true, ...input }));
    return galleryJson({ ok: true });
  });
}
export function POST(req: NextRequest) {
  return galleryRoute(req, true, async (db) => {
    const { practice } = await body(
      req,
      z.object({ practice: z.boolean() }).strict(),
    );
    const report = await storageReport(db, practice);
    checked(
      await db
        .from(STORAGE_SNAPSHOTS)
        .upsert({
          day: businessDate(),
          is_practice: practice,
          bytes: report.bytes,
        }),
    );
    return galleryJson({ ok: true });
  });
}
