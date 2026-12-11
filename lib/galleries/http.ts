import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAdmin } from "@/lib/requireAdmin";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import { GalleryError } from "./security";

export function galleryJson(value: unknown, status = 200) {
  return NextResponse.json(value, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    },
  });
}
export function galleryFailure(error: unknown) {
  if (error instanceof GalleryError)
    return galleryJson({ error: error.message }, error.status);
  if (error instanceof z.ZodError)
    return galleryJson(
      { error: error.issues[0]?.message ?? "Invalid request." },
      400,
    );
  console.error(
    "[galleries] request failed",
    error instanceof Error ? error.message : error,
  );
  return galleryJson(
    { error: "The gallery request could not be completed. Please retry." },
    500,
  );
}
export function galleryDb() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY)
    throw new GalleryError("Gallery database is not configured.", 503);
  return createSupabaseServerClient();
}
export async function galleryRoute(
  req: NextRequest,
  admin: boolean,
  action: (db: SupabaseClient) => Promise<NextResponse>,
) {
  if (admin) {
    const denied = requireAdmin(req);
    if (denied) return denied;
  }
  try {
    if (!["GET", "HEAD"].includes(req.method)) {
      const origin = req.headers.get("origin");
      if (origin && origin !== req.nextUrl.origin)
        throw new GalleryError("Request origin is not allowed.", 403);
    }
    return await action(galleryDb());
  } catch (error) {
    return galleryFailure(error);
  }
}
export async function body<S extends z.ZodType>(
  req: NextRequest,
  schema: S,
  maxBytes = 100_000,
): Promise<z.infer<S>> {
  if (Number(req.headers.get("content-length")) > maxBytes)
    throw new GalleryError("Request is too large.", 413);
  const reader = req.body?.getReader();
  if (!reader) return schema.parse(null);
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        throw new GalleryError("Request is too large.", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    // Invalid JSON is reported through the same schema validation as before.
  }
  return schema.parse(parsed);
}
export function checked<T>(result: {
  data: T;
  error: { message: string; code?: string } | null;
}): T {
  if (result.error) {
    if (result.error.code === "23505")
      throw new GalleryError("This gallery URL or upload already exists.", 409);
    throw new Error(result.error.message);
  }
  return result.data;
}
