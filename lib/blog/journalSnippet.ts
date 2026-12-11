import { toPlainText } from "./markdown";

type SnippetInput = {
  title: string;
  body: string;
  seo_title?: string | null;
  meta_description?: string | null;
};

const EXCERPT_LENGTH = 155;

/** Search preview and public metadata share the same fallback, never truncating overrides. */
export function journalSnippet(post: SnippetInput) {
  const title = post.seo_title?.trim() || post.title;
  const description = post.meta_description?.trim();
  if (description) return { title, description };
  const plain = toPlainText(post.body) || post.title;
  if (plain.length <= EXCERPT_LENGTH) return { title, description: plain };
  const end = plain.lastIndexOf(" ", EXCERPT_LENGTH - 1);
  const excerpt = end > 0 ? plain.slice(0, end) : Array.from(plain).slice(0, EXCERPT_LENGTH - 1).join("");
  return { title, description: excerpt + "…" };
}
