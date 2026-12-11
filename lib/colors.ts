// ─────────────────────────────────────────────────────────────────────────────
// lib/colors.ts — single source of truth for every color on the site
//
// TO RETHEME EVERYTHING: change only p1, p2, p3 below.
// Every page imports from here — nothing else needs to change.
// ─────────────────────────────────────────────────────────────────────────────

import { neutrals } from "./neutralColors";
import { adminColors } from "./adminColors";

const p1 = "#9d6fe8"   // ← violet  — EDIT THIS
const p2 = "#e879a0"   // ← pink    — EDIT THIS
const p3 = "#fbbf24"   // ← amber   — EDIT THIS
const page = "#fffaf5"
const pageAlt = "#fff5ed"
const warmEdge = "#eadbcb"
const warmShadow = "rgba(157,118,86,0.10)"
const white = neutrals.white
const ink = "#0e1412"
const inkSoft = "#2f3835"
const muted = "#687571"
const mutedSoft = "#8b9692"
const danger = "#b42318"
const dangerBg = "#fdecea"
const success = "#12805c"

// Derived rgba helpers
const r1 = "157,111,232"
const r2 = "232,121,160"
const r3 = "251,191,36"

export const C = {
  admin: adminColors,
  invoiceEditor: {
    page: white, ink: "#151515", body: "#444444", muted: "#767676", border: "#e6e6e6",
    row: "#f5f6f6", accent: "#16b89f", accentText: "#008a76", avatar: "#f6ecee",
    blue: "#4076dc", blueBg: "#f4f6fd", warning: "#795b12", warningBg: "#fff9e8",
  },
  // Neutral client documents, isolated from the public site and admin palettes.
  document: {
    page: "#f3f3f3", panel: white, ink: "#111111", inkSoft: neutrals.copy, inkFaint: "#737373",
    border: neutrals.line, borderStrong: "#cccccc", inset: neutrals.soft, insetBorder: neutrals.line,
    dark: neutrals.ink, darkHover: neutrals.hover, paperText: white,
    accent: "#3568ce", accentBg: "#f3f6fc", accentBorder: "#cbd8f3",
    green: "#28714b", greenBg: "#edf7f0", greenBorder: "#c5dfcf",
    red: "#b42318", redBg: "#fff1ef", redBorder: "#edccc8",
    shadow: "0 3px 14px rgba(0,0,0,0.035)", heroOverlay: "rgba(0,0,0,0.32)",
    heroFallback: "#426465",
    display: "var(--font-dm-sans), 'Helvetica Neue', sans-serif",
    mono: "var(--font-dm-sans), 'Helvetica Neue', sans-serif",
  },
  // Raw hex stops
  p1, p2, p3,
  page,
  pageAlt,
  warmEdge,
  warmShadow,
  white,
  ink,
  inkSoft,
  muted,
  mutedSoft,
  danger,
  dangerBg,
  success,
  proPage: "#f7faf8",
  // Muted copy on the light professional surfaces. #64716d holds 4.8:1 on
  // proPage and 4.4:1 on the palest hero gradient; the old #667f79 fell to
  // 3.7-4.3:1 and failed the audit's contrast check.
  proMuted: "#64716d",
  proAccent: "#3d6b5e",
  proAccentDark: "#2f554b",
  proAccentSoft: "rgba(61,107,94,0.10)",
  proAccentBorder: "rgba(61,107,94,0.28)",
  proBorder: "rgba(18,24,22,0.10)",
  proShadow: "0 14px 34px rgba(18,24,22,0.06)",
  proFilmEdge: "#dfa63f",
  white_22: "rgba(255,255,255,0.22)",
  white_82: "rgba(255,255,255,0.82)",
  modalOverlay: "rgba(14,20,18,0.55)",
  lightboxBackdrop: "rgba(8,10,9,0.95)",
  lightboxButton: "rgba(255,255,255,0.08)",

  // Main gradients
  grad:    `linear-gradient(135deg, ${p1}, ${p2}, ${p3})`,
  grad12:  `linear-gradient(135deg, ${p1}, ${p2})`,
  grad23:  `linear-gradient(135deg, ${p2}, ${p3})`,
  grad13:  `linear-gradient(135deg, ${p1}, ${p3})`,
  grad321: `linear-gradient(135deg, ${p3}, ${p2}, ${p1})`,
  grad312: `linear-gradient(135deg, ${p3}, ${p1})`,
  grad90:  `linear-gradient(90deg,  ${p1}, ${p2}, ${p3})`,
  grad90_12: `linear-gradient(90deg, ${p1}, ${p2})`,
  grad90_23: `linear-gradient(90deg, ${p2}, ${p3})`,

  // Vertical gradients (for left-side accent bars on tip cards)
  vert12:  `linear-gradient(180deg, ${p1}, ${p2})`,
  vert23:  `linear-gradient(180deg, ${p2}, ${p3})`,
  vert31:  `linear-gradient(180deg, ${p3}, ${p1})`,

  // Blobs
  blob1: `radial-gradient(circle, rgba(${r1},0.13), transparent 70%)`,
  blob2: `radial-gradient(circle, rgba(${r2},0.10), transparent 70%)`,
  blob3: `radial-gradient(circle, rgba(${r3},0.08), transparent 70%)`,

  // Warm neutral surfaces
  surface: "rgba(255,255,255,0.84)",
  surfaceStrong: "rgba(255,255,255,0.93)",
  surfaceSoft: "rgba(255,251,247,0.96)",
  surfaceWarm: `linear-gradient(135deg, rgba(255,251,247,0.98), rgba(${r2},0.08), rgba(${r3},0.08))`,
  surfaceWarmAlt: `linear-gradient(135deg, rgba(255,248,241,0.98), rgba(${r1},0.07), rgba(${r2},0.08))`,
  borderSubtle: `rgba(${r1},0.10)`,
  borderWarm: `rgba(${r2},0.14)`,
  borderWarmStrong: `rgba(${r3},0.18)`,
  shadowWarmSm: `0 8px 24px ${warmShadow}`,
  shadowWarm: `0 18px 42px ${warmShadow}`,
  shadowWarmLg: `0 26px 68px rgba(157,118,86,0.12)`,

  // Warm monotone set (the /links hub): espresso text and one clay accent on
  // the cream page. Every text color holds at least 4.5:1 on page, pageAlt
  // and white.
  warmInk: "#2a211c",
  warmBody: "#6b5d53",
  warmMuted: "#7d6e63",
  clay: "#a4583a",
  claySoft: "rgba(164,88,58,0.08)",
  clayBorder: "rgba(164,88,58,0.30)",
  warmGlow: "radial-gradient(circle, rgba(234,219,203,0.55), transparent 65%)",
  clayDeep: "#8f4a30",
  clayGlow: "radial-gradient(circle, rgba(164,88,58,0.12), transparent 65%)",

  // Soft fills (backgrounds, borders)
  p1_04:  `rgba(${r1},0.04)`,
  p1_06:  `rgba(${r1},0.06)`,
  p1_08:  `rgba(${r1},0.08)`,
  p1_10:  `rgba(${r1},0.10)`,
  p1_12:  `rgba(${r1},0.12)`,
  p1_13:  `rgba(${r1},0.13)`,
  p1_15:  `rgba(${r1},0.15)`,
  p1_18:  `rgba(${r1},0.18)`,
  p1_20:  `rgba(${r1},0.20)`,
  p1_25:  `rgba(${r1},0.25)`,
  p1_30:  `rgba(${r1},0.30)`,
  p1_35:  `rgba(${r1},0.35)`,
  p2_06:  `rgba(${r2},0.06)`,
  p2_08:  `rgba(${r2},0.08)`,
  p2_09:  `rgba(${r2},0.09)`,
  p2_10:  `rgba(${r2},0.10)`,
  p2_12:  `rgba(${r2},0.12)`,
  p2_15:  `rgba(${r2},0.15)`,
  p2_18:  `rgba(${r2},0.18)`,
  p2_20:  `rgba(${r2},0.20)`,
  p2_25:  `rgba(${r2},0.25)`,
  p2_30:  `rgba(${r2},0.30)`,
  p3_08:  `rgba(${r3},0.08)`,
  p3_10:  `rgba(${r3},0.10)`,
  p3_15:  `rgba(${r3},0.15)`,
  p3_18:  `rgba(${r3},0.18)`,
  p3_30:  `rgba(${r3},0.30)`,

  // Grid background (used on hero sections)
  gridBg: (opacity = 0.04) => ({
    backgroundImage: `linear-gradient(rgba(${r1},${opacity}) 1px,transparent 1px),linear-gradient(90deg,rgba(${r1},${opacity}) 1px,transparent 1px)`,
    backgroundSize: "40px 40px",
  }),

  // CTA grid overlay (on gradient banners)
  ctaGrid: {
    backgroundImage: `linear-gradient(rgba(255,255,255,0.06) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,0.06) 1px,transparent 1px)`,
    backgroundSize: "24px 24px",
  },

  ctaGridLg: {
    backgroundImage: `linear-gradient(rgba(255,255,255,0.06) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,0.06) 1px,transparent 1px)`,
    backgroundSize: "28px 28px",
  },

  // Vignette overlay (fades grid at edges)
  vignette: {
    background: `radial-gradient(ellipse at 50% 50%,transparent 30%,${page} 78%)`,
  },

  // Text gradient (logo, headings)
  text: {
    background: `linear-gradient(135deg, ${p1}, ${p2}, ${p3})`,
    WebkitBackgroundClip: "text" as const,
    WebkitTextFillColor: "transparent" as const,
    backgroundClip: "text" as const,
  },
  text12: {
    background: `linear-gradient(135deg, ${p1}, ${p2})`,
    WebkitBackgroundClip: "text" as const,
    WebkitTextFillColor: "transparent" as const,
    backgroundClip: "text" as const,
  },
  text23: {
    background: `linear-gradient(135deg, ${p2}, ${p3})`,
    WebkitBackgroundClip: "text" as const,
    WebkitTextFillColor: "transparent" as const,
    backgroundClip: "text" as const,
  },
  text321: {
    background: `linear-gradient(135deg, ${p3}, ${p2}, ${p1})`,
    WebkitBackgroundClip: "text" as const,
    WebkitTextFillColor: "transparent" as const,
    backgroundClip: "text" as const,
  },
} as const
