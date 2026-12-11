import type { CSSProperties } from "react";
import { Cormorant_Garamond } from "next/font/google";
import { C } from "@/lib/colors";

export const editorial = Cormorant_Garamond({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-editorial", display: "swap" });
export const draftPalette = {
  "--draft-paper": C.white,
  "--draft-white": C.white,
  "--draft-ink": C.document.dark,
  "--draft-copy": C.document.inkSoft,
  "--draft-muted": C.document.inkFaint,
  "--draft-line": C.document.border,
  "--draft-soft": C.document.inset,
  "--public-anchor-offset": "100px",
  "--draft-radius": "12px",
  "--draft-control-radius": "8px",
} as CSSProperties;
