import { cachePublicContent } from "@/lib/publicContentCache";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import type { BlogPost } from "@/lib/professionalData";

export type StoryPhoto = { url: string; description?: string; ratio?: number };
const PHOTOS_TABLE = "session_photos";
const DERIVATIVE_ID = /\/storage\/v1\/object\/public\/grad-photos\/engine\/[\da-f-]{36}\/([\da-f-]{36})\/[\da-f]{64}\.jpg$/i;
const BATCH_SIZE = 80;

// Original display proportions are only a layout hint. The final derivative
// may have been EXIF-rotated, so contain it without cropping or stretching.
const loadRatios = cachePublicContent(async (ids: string[]): Promise<Record<string, number>> => {
  const { data, error } = await createSupabaseServerClient()
    .from(PHOTOS_TABLE)
    .select("public_derivative_url,width,height")
    .in("id", ids)
    .not("public_derivative_url", "is", null);
  if (error) {
    console.error("Could not reserve journal photo proportions", error);
    return {};
  }
  return Object.fromEntries((data ?? [])
    .filter(photo => photo.width > 0 && photo.height > 0)
    .map(photo => [photo.public_derivative_url, photo.width / photo.height]));
}, ["journal-public-photo-ratios"]);

async function photoRatios(urls: string[]) {
  const ids = [...new Set(urls.flatMap(url => DERIVATIVE_ID.exec(url)?.[1] ?? []))].sort();
  const batches = Array.from({ length: Math.ceil(ids.length / BATCH_SIZE) }, (_, i) =>
    ids.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE));
  const results = await Promise.all(batches.map(batch => loadRatios(batch)));
  return Object.assign({}, ...results) as Record<string, number>;
}

export async function storyPhotos(post: BlogPost) {
  const extras = post.extra_image_urls ?? [];
  const ratios = await photoRatios([post.cover_image_url ?? "", ...extras]);
  const photo = (url: string, alt?: string | null): StoryPhoto => ({
    url, description: alt?.trim() || undefined, ratio: ratios[url],
  });
  const cover = post.cover_image_url ? photo(post.cover_image_url, post.cover_image_alt) : null;
  const gallery = extras.flatMap((url, i) => url ? [photo(url, post.extra_image_alts?.[i])] : []);
  return { cover, gallery };
}
