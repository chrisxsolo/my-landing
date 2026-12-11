import { neutrals } from "./neutralColors";

// The studio shares the public site's paper and ink. Smaller labels need
// extra contrast on selected rows, badges and input surfaces.
export const adminColors = {
  page: neutrals.white,
  bar: "rgba(255,255,255,0.94)",
  panel: neutrals.white,
  panelSolid: neutrals.white,
  panelHover: "#f9f9f9",
  border: neutrals.line,
  borderStrong: "#858585",
  rowBorder: "#ededed",
  inset: neutrals.soft,
  insetStrong: "#ebebeb",
  shadow: "0 1px 2px rgba(0,0,0,0.025), 0 4px 14px rgba(0,0,0,0.025)",
  shadowHover: "0 2px 4px rgba(0,0,0,0.04), 0 12px 32px rgba(0,0,0,0.08)",
  scrim: "rgba(20,20,20,0.36)",

  ink: neutrals.ink,
  inkSoft: neutrals.copy,
  inkFaint: "#606060",
  placeholder: "#646464",
  disabled: "#666666",
  link: neutrals.ink,
  controlBorder: "#858585",

  action: neutrals.ink,
  actionHover: neutrals.hover,
  actionText: neutrals.white,
  onAction: "rgba(255,255,255,0.18)",
  glow: "0 2px 6px rgba(0,0,0,0.10)",

  // Status, calendar and reporting colors also support white text when solid.
  green: "#226849",
  greenBg: "#edf7f1",
  greenBorder: "#c2dfce",
  amber: "#82520e",
  amberBg: "#fff6e6",
  amberBorder: "#ead7b5",
  blue: "#305b91",
  blueBg: "#eff5fc",
  blueBorder: "#c8d9ee",
  red: "#a33232",
  redBg: "#fff1ef",
  redBorder: "#edccc8",
  pink: "#983961",
  violet: "#674996",
  violetBg: "#f5f1fb",
  violetBorder: "#dbd0ed",
  orange: "#964418",
  orangeBg: "#fff2e9",
  neutralBg: "#f2f2f2",

  display: "'Fraunces', Georgia, 'Times New Roman', serif",
  mono: "'IBM Plex Mono', ui-monospace, 'SF Mono', Menlo, monospace",
} as const;
