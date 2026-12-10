import type { CSSProperties } from "react";
import { T as adminTheme } from "@/app/admin/adminTheme";
import { C } from "@/lib/colors";

// The editor is a paper workspace; other invoice screens retain their theme.
export const T = Object.fromEntries(Object.entries(adminTheme).map(([key, fallback]) =>
  [key, `var(--invoice-${key}, ${fallback})`])) as Record<keyof typeof adminTheme, string>;

const paper = C.document;
const overrides: Partial<Record<keyof typeof adminTheme, string>> = {
  page: paper.panel, panel: paper.panel, panelSolid: paper.panel, panelHover: paper.inset,
  border: paper.border, borderStrong: paper.borderStrong, rowBorder: paper.border,
  inset: paper.panel, insetStrong: paper.inset, shadow: "none", shadowHover: paper.shadow,
  ink: paper.ink, inkSoft: paper.inkSoft, inkFaint: paper.inkFaint,
  action: C.success, actionText: C.white, glow: "none", amber: C.success,
  amberBg: C.proAccentSoft, amberBorder: C.proAccentBorder,
  green: paper.green, greenBg: paper.greenBg, greenBorder: paper.greenBorder,
  red: paper.red, redBg: paper.redBg, redBorder: paper.redBorder,
  blue: paper.accent, blueBg: paper.accentBg, blueBorder: paper.accentBorder,
  neutralBg: paper.inset, display: paper.display, mono: paper.mono,
};
export const editorPaperStyle = {
  ...Object.fromEntries(Object.entries(overrides).map(([key, value]) => [`--invoice-${key}`, value])),
  "--invoice-input-radius": "2px",
  "--invoice-color-scheme": "light",
  background: paper.panel, color: paper.ink, fontFamily: paper.display, colorScheme: "light",
} as CSSProperties;
