import sharp from "sharp";
import { MAX_IMAGE_PIXELS } from "@/lib/contentEngine/uploadConfig";

export function trustedImage(value: unknown, base = process.env.NEXT_PUBLIC_SUPABASE_URL): value is string {
  if (!base || typeof value !== "string" || !URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    url.protocol === "https:" &&
    url.origin === new URL(base).origin &&
    !url.username &&
    !url.password &&
    url.pathname.startsWith("/storage/v1/object/public/grad-photos/") &&
    !/%2f|%5c|%2e/i.test(url.pathname)
  );
}

// Auto-orient before removing EXIF. Preserve the embedded colour profile.
export async function publicDerivative(bytes: Buffer, path: string) {
  const image = sharp(bytes, { limitInputPixels: MAX_IMAGE_PIXELS }).rotate().keepIccProfile();
  const info = await image.metadata();
  if ((info.pages ?? 1) > 1) throw new Error("Use a single still photograph.");
  if (/\.png$/i.test(path)) return image.png().toBuffer();
  if (/\.webp$/i.test(path)) return image.webp({ quality: 94 }).toBuffer();
  if (/\.avif$/i.test(path)) return image.avif({ quality: 85, effort: 3 }).toBuffer();
  return image.jpeg({ quality: 95, chromaSubsampling: "4:4:4" }).toBuffer();
}

type Metadata = {
  meta_description: string | null;
  meta_keywords: string | null;
  cover_image_alt: string | null;
  extra_image_alts: string[] | null;
};
export function mergeSeo(row: Metadata & { extra_image_urls: string[] | null }, generated: Partial<Metadata>) {
  const keep = (current?: string | null, proposed?: string | null) => (current?.trim() ? current : proposed || "");
  return {
    meta_description: keep(row.meta_description, generated.meta_description),
    meta_keywords: row.meta_keywords ?? "",
    cover_image_alt: keep(row.cover_image_alt, generated.cover_image_alt),
    extra_image_alts: (row.extra_image_urls ?? []).map((_, i) =>
      keep(row.extra_image_alts?.[i], generated.extra_image_alts?.[i]),
    ),
  };
}
