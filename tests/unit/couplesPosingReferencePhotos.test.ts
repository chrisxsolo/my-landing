import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ReferencePhotos, { type ReferencePhoto } from "@/app/admin/guides/couples-posing/ReferencePhotos";
import { adjacentPhotoIndices } from "@/app/admin/guides/couples-posing/useReferencePhotoWarmup";

const imgTags = (html: string) => html.match(/<img\b[^>]*>/g) ?? [];

function photo(index: number, overrides: Partial<ReferencePhoto> = {}): ReferencePhoto {
  return {
    id: `photo-${index}`, image_url: `/reference-${index}.jpg`, title: `Reference ${index}`,
    internal_notes: null, client_notes: null, creator_name: null, attribution_text: null,
    categories: ["Sitting Poses"], related_prompt_number: null, width: 1200, height: 1500, alt_text: null,
    ...overrides,
  };
}

const render = (props: { photos: ReferencePhoto[]; loadError?: boolean }) =>
  renderToStaticMarkup(createElement(ReferencePhotos, {
    photos: props.photos, loadError: props.loadError ?? false,
    categories: ["Walking and Movement", "Sitting Poses", "Lighting"],
  }));

describe("private posing guide reference photos", () => {
  it("shows every photo, loading each tile lazily", () => {
    const html = render({ photos: Array.from({ length: 20 }, (_, index) => photo(index)) });
    const tiles = imgTags(html);
    expect(tiles).toHaveLength(20);
    expect(tiles.every((tag) => tag.includes('loading="lazy"'))).toBe(true);
    expect(html).toContain("All photos (20)");
  });

  it("offers only the categories that have photos", () => {
    const html = render({ photos: [photo(1), photo(2, { categories: ["Lighting"] })] });
    expect(html).toContain("<option>Sitting Poses</option>");
    expect(html).toContain("<option>Lighting</option>");
    expect(html).not.toContain("Walking and Movement");
  });

  it("skips a photo whose file could not be signed", () => {
    const html = render({ photos: [photo(1), photo(2, { image_url: null })] });
    expect(imgTags(html)).toHaveLength(1);
  });

  it("says so when there are no photos or they failed to load", () => {
    expect(render({ photos: [] })).toContain("No reference photos yet");
    expect(render({ photos: [], loadError: true })).toContain("load photos");
  });

  it("warms only the open photo's neighbours, and nothing while the viewer is closed", () => {
    expect(adjacentPhotoIndices(null, 20)).toEqual([]);
    expect(adjacentPhotoIndices(0, 20)).toEqual([1, 19]);
    expect(adjacentPhotoIndices(19, 20)).toEqual([0, 18]);
    expect(adjacentPhotoIndices(0, 2)).toEqual([1]);
    expect(adjacentPhotoIndices(0, 1)).toEqual([]);
  });
});
