import type { CSSProperties } from "react";
import { T as adminTheme } from "@/app/admin/adminTheme";
import { C } from "@/lib/colors";

// The editor is a paper workspace; other invoice screens retain their theme.
export const T = Object.fromEntries(Object.entries(adminTheme).map(([key, fallback]) =>
  [key, `var(--invoice-${key}, ${fallback})`])) as Record<keyof typeof adminTheme, string>;

const paper = C.document;
const editor = C.invoiceEditor;
const overrides: Partial<Record<keyof typeof adminTheme, string>> = {
  page: paper.panel, panel: paper.panel, panelSolid: paper.panel, panelHover: paper.inset,
  border: paper.border, borderStrong: paper.borderStrong, rowBorder: paper.border,
  inset: editor.page, insetStrong: editor.row, shadow: "none", shadowHover: paper.shadow,
  ink: editor.ink, inkSoft: editor.body, inkFaint: editor.muted,
  action: editor.accent, actionText: C.white, glow: "none", amber: editor.accentText,
  amberBg: editor.warningBg, amberBorder: editor.border,
  green: paper.green, greenBg: paper.greenBg, greenBorder: paper.greenBorder,
  red: paper.red, redBg: paper.redBg, redBorder: paper.redBorder,
  blue: editor.blue, blueBg: editor.blueBg, blueBorder: paper.accentBorder,
  violet: editor.body, violetBg: editor.row, violetBorder: editor.border,
  neutralBg: editor.row, scrim: C.modalOverlay, display: paper.display, mono: paper.mono,
};
export const editorPaperStyle = {
  ...Object.fromEntries(Object.entries(overrides).map(([key, value]) => [`--invoice-${key}`, value])),
  "--invoice-input-radius": "0px",
  "--invoice-color-scheme": "light",
  background: paper.panel, color: paper.ink, fontFamily: paper.display, colorScheme: "light",
} as CSSProperties;
