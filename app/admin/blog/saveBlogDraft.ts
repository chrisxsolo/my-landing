import { uploadToSignedTarget } from "@/lib/adminSignedUpload";
import type { BlogPostDraftDto, DraftImageRef } from "@/lib/contentPublishing/types";
import { publishingApi } from "@/app/admin/publishing/publishingApi";
import type { BlogPost } from "./BlogPostList";
import { localDateTime, slugify } from "./blogFormHelpers";
import { getBlogCategorySlugs } from "@/lib/blogCategories";

export interface DraftFormFields {
  title: string;
  body: string;
  slug: string;
  seo_title: string;
  meta_description: string;
  meta_keywords: string;
  sites: string[];
  published_at: string;
}
export type Source = BlogPost | BlogPostDraftDto | null;
export type Photo = { preview: string | null; alt: string } & ({ file: File } | { ref: DraftImageRef });
export interface Photos { cover: Photo | null; gallery: Photo[] }

export function fieldsFor(source: Source): DraftFormFields {
  return {
    title: source?.title ?? "", body: source?.body ?? "", slug: source?.slug ?? "",
    seo_title: source?.seo_title ?? "", meta_description: source?.meta_description ?? "",
    meta_keywords: source?.meta_keywords ?? "", sites: source?.sites?.length ? source.sites : ["professional"],
    published_at: localDateTime(source?.published_at ? new Date(source.published_at) : new Date()),
  };
}

export function photosFor(source: Source): Photos {
  if (source && "images" in source) {
    const photos = source.images.map((ref, index) => ({ ref, preview: source.previewUrls[index] ?? null, alt: ref.alt }));
    return { cover: photos[0] ?? null, gallery: photos.slice(1) };
  }
  const photo = (url: string, alt = "") => ({ preview: url, ref: { url, alt }, alt });
  return {
    cover: source?.cover_image_url ? photo(source.cover_image_url, source.cover_image_alt ?? "") : null,
    gallery: (source?.extra_image_urls ?? []).map((url, i) => photo(url, source?.extra_image_alts?.[i] ?? "")),
  };
}

export function textFields(form: DraftFormFields) {
  return {
    title: form.title.trim(), body: form.body, slug: slugify(form.slug || form.title),
    seo_title: form.seo_title.trim() || null, meta_description: form.meta_description.trim() || null,
    meta_keywords: form.meta_keywords.trim() || null, sites: form.sites,
  };
}

async function privateImage(id: string, photo: Photo): Promise<DraftImageRef> {
  const ref = "ref" in photo ? photo.ref : { path: (await uploadToSignedTarget("blog-draft", id, photo.file)).path };
  return { ...ref, alt: photo.alt };
}

// Keep the ID immediately, even if the next upload fails. Retrying then updates that draft.
export async function saveBlogDraft(form: DraftFormFields, photos: Photos, existing: BlogPostDraftDto | null,
  created: (draft: BlogPostDraftDto) => void) {
  const fields = textFields(form);
  // Keep the first revision incomplete until every image is attached. A
  // dropped upload cannot leave a seemingly publishable photo-less copy.
  const pending = photos.cover || photos.gallery.length;
  const draft = existing ?? (await publishingApi.createDraft(pending ? { ...fields, title: "" } : fields)).draft;
  if (!existing) created(draft);
  const images: DraftImageRef[] = [];
  if (photos.cover) images.push(await privateImage(draft.id, photos.cover));
  for (const photo of photos.gallery) images.push(await privateImage(draft.id, photo));
  if (!existing && !images.length) return { draft, scheduleCancelled: false };
  return publishingApi.updateDraft(draft.id, draft.revision, { ...fields, images });
}

export function duplicatePost(post: BlogPost) {
  const archives = getBlogCategorySlugs();
  const sites = ["professional", ...(post.sites ?? []).filter(tag => archives.includes(tag))];
  const form = { ...fieldsFor(post), title: (post.title + " (copy)").slice(0, 300), slug: post.slug.slice(0, 295) + "-copy", sites };
  return saveBlogDraft(form, photosFor(post), null, () => {});
}
