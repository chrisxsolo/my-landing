import { expect, it } from "vitest";
import { reviewArticle, reviewLibrary, linkEdit, type Story } from "@/lib/blog/review";
const story: Story = {
  id: 1,
  slug: "grad-day",
  title: "Stanford graduation photos",
  body: "I met them at Stanford University for Stanford graduation photos.",
  published_at: "2026-01-01",
  cover_image_url: "a",
  cover_image_alt: "Cap",
};
const other = { ...story, id: 2, slug: "other", body: "Stanford graduation photos at sunset." };
it("links a whole school name once, preserves markdown and ignores exclusions", () => {
  const r = reviewArticle(story, [], []);
  const link = r.suggestions.find((s) => s.path === "/grads/stanford")!;
  expect(linkEdit(story.body, link)).toBe(
    "I met them at [Stanford University](/grads/stanford) for Stanford graduation photos.",
  );
  for (const body of [
    "[Stanford University](https://example.org)",
    "Stanford [campus](/grads/stanford?from=blog)",
    "notStanford",
    "## Stanford University",
  ]) {
    expect(reviewArticle({ ...story, body }, [], []).suggestions.some((s) => s.path === link.path)).toBe(false);
  }
  expect(reviewArticle(story, [], [], [link.path]).suggestions.some((s) => s.path === link.path)).toBe(false);
});
it("distinguishes similar intent and missing alt text from hard errors", () => {
  const r = reviewArticle({ ...story, cover_image_alt: "", body: story.body + " [broken](/blog/gone)" }, [other], []);
  expect(r.critical.join()).toContain("/blog/gone");
  expect(r.recommended.join()).toMatch(/cover/i);
  expect(r.overlap.map((p) => p.id)).toEqual([2]);
});
it("finds reverse links and separates drafts and incoming editorial links", () => {
  const library = reviewLibrary([story, other, { ...story, id: 3, is_unpublished: true }], []);
  expect(library).toHaveLength(2);
  expect(library[0].suggestions.map((s) => s.path)).toContain("/blog/other");
  const linked = reviewLibrary([{ ...story, body: "[Sunset](/blog/other)" }, other], []);
  expect(linked.find((r) => r.post.id === 2)?.incoming).toEqual([story.title]);
});
