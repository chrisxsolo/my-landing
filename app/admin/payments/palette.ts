import { C } from "@/lib/colors";

const T = C.admin;

export const REV = {
  canvas: T.page,
  canvasBorder: T.border,
  panel: T.panel,
  panelHover: T.panelHover,
  panelBorder: T.border,
  panelBorderStrong: T.controlBorder,
  inset: T.inset,
  shadow: T.shadow,
  overlay: T.panelSolid,
  scrim: T.scrim,
  rowBorder: T.rowBorder,
  optionBg: T.panelSolid,

  action: T.action,
  actionText: T.actionText,
  text: T.ink,
  textSoft: T.inkSoft,
  textFaint: T.inkFaint,

  accent: T.green,
  accentDeep: C.proAccentDark,
  accentBg: T.greenBg,
  violet: T.violet,
  violetBg: T.violetBg,
  pink: T.pink,
  amber: T.amber,
  amberBg: T.amberBg,
  orange: T.orange,
  orangeBg: T.orangeBg,
  red: T.red,
  redBg: T.redBg,
  blue: T.blue,
  blueBg: T.blueBg,
  neutral: T.inkFaint,
  neutralBg: T.neutralBg,
} as const;

export const METHOD_META: Record<string, { label: string; color: string; bg: string }> = {
  Venmo: { label: "Venmo", color: T.blue, bg: T.blueBg },
  Zelle: { label: "Zelle", color: T.violet, bg: T.violetBg },
  PayPal: { label: "PayPal", color: T.orange, bg: T.orangeBg },
  "Cash App": { label: "Cash App", color: T.green, bg: T.greenBg },
  Pixieset: { label: "Pixieset", color: T.pink, bg: T.redBg },
  other: { label: "Other", color: T.inkFaint, bg: T.neutralBg },
};

export const SERVICE_COLORS: Record<string, string> = {
  graduation: REV.accent,
  couples: REV.pink,
  family: REV.amber,
  portrait: REV.blue,
  event: REV.violet,
  other: REV.neutral,
  unlinked: REV.textFaint,
};

export const SEVERITY_META = {
  high: { label: "High", color: REV.red, bg: REV.redBg },
  medium: { label: "Medium", color: REV.orange, bg: REV.orangeBg },
  low: { label: "Low", color: REV.neutral, bg: REV.neutralBg },
} as const;

/** Ordinal palette for ranked bars / donut segments. */
export const SERIES_COLORS = [REV.accent, REV.violet, REV.blue, REV.amber, REV.pink, REV.orange, REV.neutral];
