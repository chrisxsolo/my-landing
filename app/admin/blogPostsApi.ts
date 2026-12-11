// Typed fetch client for the per-post admin routes that work for EVERY blog
// post (Content Engine journals and legacy BlogTab posts alike): the published
// image inventory, gallery removal, cover replacement and revision history.
// Cookie auth rides along (same origin). Errors carry the server's message.
import type { PostImageInventory, RemoveGalleryImageResult, ReplaceCoverResult } from "@/lib/blog/publishedImages";
import type { RestoreResult, RevisionSummary } from "@/lib/blog/postRevisions";

import type { BlogPost } from "./blog/BlogPostList";

const POSTS_API = "/api/admin/blog-posts";
const IMAGES_API = "/api/admin/blog-posts/images";
const REVISIONS_API = "/api/admin/blog-posts/revisions";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init, credentials: "include",
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(typeof body.error === "string" ? body.error : `request failed (${res.status})`);
  return body as T;
}

export const blogPostsApi = {
  list: () => request<{ posts: BlogPost[] }>(POSTS_API),
  create: (fields: Record<string, unknown>) => request<{ id: number }>(POSTS_API, { method: "POST", body: JSON.stringify(fields) }),
  update: (id: number, updates: Record<string, unknown>) =>
    request(POSTS_API, { method: "PATCH", body: JSON.stringify({ id, updates, correctPublicationDate: "published_at" in updates || undefined }) }),
  deletePost: (id: number) => request(POSTS_API + "?id=" + id, { method: "DELETE" }),
  sync: (fields: Record<string, unknown>) => request("/api/admin/image-library", { method: "POST", body: JSON.stringify(fields) }),
  generateSeo: (postId: number) => request<{ unchanged?: boolean }>("/api/admin/blog-seo", { method: "POST", body: JSON.stringify({ postId }) }),
  images: (postId: number) => request<PostImageInventory>(`${IMAGES_API}?id=${postId}`),
  removeGalleryImage: (postId: number, url: string) =>
    request<RemoveGalleryImageResult>(IMAGES_API, { method: "DELETE", body: JSON.stringify({ id: postId, url }) }),
  replaceCover: (postId: number, url: string, keepOldInGallery: boolean) =>
    request<ReplaceCoverResult>(IMAGES_API, {
      method: "PATCH", body: JSON.stringify({ id: postId, action: "replace-cover", url, keepOldInGallery }),
    }),
  revisions: (postId: number) => request<{ revisions: RevisionSummary[] }>(`${REVISIONS_API}?id=${postId}`),
  restoreRevision: (postId: number, revisionId: number) =>
    request<RestoreResult>(REVISIONS_API, { method: "POST", body: JSON.stringify({ postId, revisionId }) }),
};
