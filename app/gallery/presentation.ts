import type { CSSProperties } from "react";
import { C } from "@/lib/colors";
import { designSchema, type GalleryDesign } from "@/lib/galleries/settings";
import s from "./presentation.module.css";
export function galleryPresentation(value?: GalleryDesign) {
  const design = designSchema.parse(value ?? {});
  const dark = design.background === "dark";
  return {
    className: s.presentation,
    "data-layout": design.layout,
    "data-navigation": design.navigation,
    style: {
      "--g-panel": dark
        ? C.document.dark
        : design.background === "warm"
          ? C.page
          : C.white,
      "--g-ink": dark ? C.white : C.document.ink,
      "--g-muted": dark ? C.white_82 : C.document.inkSoft,
      "--g-border": dark ? C.document.inkSoft : C.document.border,
      "--g-inset": dark ? C.document.darkHover : C.document.inset,
      "--gallery-gap": { small: "8px", medium: "18px", large: "32px" }[
        design.spacing
      ],
      "--gallery-columns": design.desktop_columns,
      "--gallery-mobile-columns": design.mobile_columns,
      "--gallery-row": { small: "180px", medium: "260px", large: "360px" }[
        design.thumbnail_size
      ],
      "--gallery-heading":
        design.typography === "serif"
          ? "Georgia, serif"
          : "var(--font-dm-sans), sans-serif",
    } as CSSProperties,
  };
}
