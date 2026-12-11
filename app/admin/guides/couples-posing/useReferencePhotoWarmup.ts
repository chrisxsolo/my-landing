"use client";

import { useEffect } from "react";
import { getImageProps } from "next/image";
import { warmPhoto } from "@/lib/photoWarmup";
import supabaseImageLoader from "@/lib/supabaseImageLoader";

type WarmablePhoto = { image_url: string | null; width: number | null; height: number | null };

// The viewer shows a larger variant than the grid tile. Prepare it only when
// a tile is hovered or focused, or for the photos one tap away from the open
// one. Decoding the whole gallery up front costs megabytes on a phone.
export function warmReferencePhoto(image: WarmablePhoto) {
  if (!image.image_url) return;
  const { props } = getImageProps({
    src: image.image_url, alt: "", width: image.width || 1600,
    height: image.height || 2000, sizes: "95vw", loader: supabaseImageLoader,
  });
  void warmPhoto({ src: props.src, srcSet: props.srcSet, sizes: props.sizes });
}

/** Indices the viewer can move to from `active`: the next and previous photo. */
export function adjacentPhotoIndices(active: number | null, total: number): number[] {
  if (active === null || total < 2) return [];
  const next = (active + 1) % total;
  const previous = (active - 1 + total) % total;
  return next === previous ? [next] : [next, previous];
}

export default function useReferencePhotoWarmup(images: WarmablePhoto[], active: number | null) {
  useEffect(() => {
    adjacentPhotoIndices(active, images.length).forEach((index) => warmReferencePhoto(images[index]));
  }, [active, images]);
}
