import type { CSSProperties } from "react";
import { C } from "@/lib/colors";
import { galleryTheme } from "@/app/admin/galleries/ui";
export const theme = {
  ...galleryTheme,
  "--g-hero": C.document.heroFallback,
  "--g-white": C.white,
  "--g-shade": C.document.heroOverlay,
  "--g-lightbox": C.lightboxBackdrop,
} as CSSProperties;
