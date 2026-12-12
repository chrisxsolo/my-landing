import { parsePortalSchedule } from "@/lib/portalSchedule";
import { prepareLivePhoto } from "./blogFormHelpers";
import { uploadImage } from "@/lib/uploadImage";
import { blogPostsApi } from "../blogPostsApi";
import type { BlogPost } from "./BlogPostList";
import { textFields, fieldsFor, type Photo, type Photos, type DraftFormFields } from "./saveBlogDraft";

async function publicUrl(photo: Photo) {
  if ("ref" in photo) {
    if (!photo.ref.url) throw new Error("Publish private photos through their draft.");
    return photo.ref.url;
  }
  let reason = "Photo upload failed";
  const url = await uploadImage(await prepareLivePhoto(photo.file), "blog", msg => { reason = msg; });
  if (!url) throw new Error(reason);
  return url;
}

async function imageFields(photos: Photos) {
  const cover = photos.cover ? await publicUrl(photos.cover) : null;
  const gallery: string[] = [];
  for (const item of photos.gallery) gallery.push(await publicUrl(item));
  return {
    cover_image_url: cover, cover_image_alt: photos.cover?.alt || null, extra_image_urls: gallery,
    extra_image_alts: photos.gallery.map(item => item.alt),
  };
}

function changes(post: BlogPost, form: DraftFormFields, publishedAt: string, images: Awaited<ReturnType<typeof imageFields>>) {
  const before = {
    ...textFields(fieldsFor(post)), cover_image_url: post.cover_image_url, cover_image_alt: post.cover_image_alt || null,
    extra_image_urls: post.extra_image_urls ?? [], extra_image_alts: (post.extra_image_urls ?? []).map((_, i) => post.extra_image_alts?.[i] ?? ""),
  };
  const next = { ...textFields(form), ...images };
  const entries = Object.entries(next).filter(([key, val]) => JSON.stringify(before[key as keyof typeof before]) !== JSON.stringify(val));
  const updates = Object.fromEntries(entries);
  if ("extra_image_urls" in updates) updates.extra_image_alts = images.extra_image_alts;
  if ("cover_image_url" in updates) updates.cover_image_alt = images.cover_image_alt;
  if (form.published_at !== fieldsFor(post).published_at) updates.published_at = publishedAt;
  return updates;
}

export async function saveLivePost(form: DraftFormFields, photos: Photos, post: BlogPost | null) {
  const text = textFields(form);
  if (!text.title || !form.body.trim() || !text.slug) throw new Error("Enter a title, URL slug and body.");
  const unchanged = post && form.published_at === fieldsFor(post).published_at;
  const date = new Date(unchanged ? post.published_at : parsePortalSchedule(form.published_at) ?? NaN);
  if (!Number.isFinite(date.getTime())) throw new Error("Choose a valid Pacific time outside a skipped or repeated hour.");
  if (date.getTime() > Date.now() && (!post || form.published_at !== fieldsFor(post).published_at))
    throw new Error("Choose a past date or use Schedule for a future post.");
  const images = await imageFields(photos);
  const updates = post ? changes(post, form, date.toISOString(), images) : null;
  if (post && updates && Object.keys(updates).length) await blogPostsApi.update(post.id, updates);
  const id = post?.id ?? (await blogPostsApi.create({ ...text, ...images, category: "professional", published_at: date.toISOString() })).id;
  const sync = !updates || ["title", "slug", "cover_image_url", "extra_image_urls"].some(key => key in updates);
  const syncFailed = sync && (images.cover_image_url || images.extra_image_urls.length) ?
    await blogPostsApi.sync({ mode: "sync-post", postId: id, postSlug: text.slug, postTitle: text.title,
      coverImageUrl: images.cover_image_url, extraImageUrls: images.extra_image_urls })
      .then(() => false).catch(err => { console.error("[blog] library sync failed", err); return true; }) : false;
  return { slug: text.slug, syncFailed, publishedAt: date.getTime() };
}
