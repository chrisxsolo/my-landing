"use client";
// Shared glass primitives for the Revenue command center: panels, animated
// numbers, deltas, sparklines, tooltips, skeletons and empty states.
// All motion respects prefers-reduced-motion.

import { createPortal } from "react-dom";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { fmtMoney, fmtPct } from "@/lib/revenue/format";
import type { Delta } from "@/lib/revenue/calc";
import { REV } from "./palette";

function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

// ── Panels ──────────────────────────────────────────────────────────────────
export function GlassPanel({ children, className = "", hoverable = false }: {
  children: ReactNode; className?: string; hoverable?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl transition-[background,border-color,transform] duration-200 ${hoverable ? "hover:-translate-y-px" : ""} ${className}`}
      style={{ background: REV.panel, border: `1px solid ${REV.panelBorder}`, boxShadow: REV.shadow }}
      onMouseEnter={hoverable ? e => { e.currentTarget.style.background = REV.panelHover; e.currentTarget.style.borderColor = REV.panelBorderStrong; } : undefined}
      onMouseLeave={hoverable ? e => { e.currentTarget.style.background = REV.panel; e.currentTarget.style.borderColor = REV.panelBorder; } : undefined}>
      {children}
    </div>
  );
}

export function SectionHeader({ kicker, title, accent = REV.accent, right }: {
  kicker: string; title: string; accent?: string; right?: ReactNode;
}) {
  return (
    <div className="flex items-end justify-between gap-3 flex-wrap mb-4">
      <div>
        <p className="text-[10px] font-black uppercase tracking-[0.18em] mb-1" style={{ color: accent }}>{kicker}</p>
        <h3 className="text-base font-black leading-tight" style={{ color: REV.text }}>{title}</h3>
      </div>
      {right}
    </div>
  );
}

// ── Animated money counter (150–500ms, reduced-motion aware) ────────────────
export function CountUp({ cents, className, color, formatter = fmtMoney }: {
  cents: number; className?: string; color?: string; formatter?: (cents: number) => string;
}) {
  const reduced = useReducedMotion();
  const [val, setVal] = useState(0);
  const prev = useRef(0);
  useEffect(() => {
    if (reduced) { prev.current = cents; return; }
    const from = prev.current;
    const t0 = performance.now();
    const dur = 450;
    let raf = 0;
    function tick(now: number) {
      const t = Math.min((now - t0) / dur, 1);
      const ease = 1 - Math.pow(1 - t, 3);
      setVal(Math.round(from + (cents - from) * ease));
      if (t < 1) raf = requestAnimationFrame(tick);
      else prev.current = cents;
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [cents, reduced]);
  return <span className={className} style={color ? { color } : undefined}>{formatter(reduced ? cents : val)}</span>;
}

// ── Comparison delta chip ───────────────────────────────────────────────────
// Color is never the only signal: arrows + text carry the direction too.
export function DeltaChip({ delta, compareLabel, invert = false }: {
  delta: Delta; compareLabel: string | null; invert?: boolean;
}) {
  if (delta.kind === "none" || !compareLabel) {
    return <span className="text-[10px] font-bold" style={{ color: REV.textFaint }}>No prior-period data</span>;
  }
  if (delta.kind === "zero") {
    return <span className="text-[10px] font-bold" style={{ color: REV.textFaint }}>No activity in either period</span>;
  }
  if (delta.kind === "new") {
    return (
      <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md" style={{ background: REV.accentBg, color: REV.accent }}>
        New — {compareLabel} was $0
      </span>
    );
  }
  const good = invert ? delta.ratio <= 0 : delta.ratio >= 0;
  const arrow = delta.ratio > 0 ? "▲" : delta.ratio < 0 ? "▼" : "—";
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-black px-1.5 py-0.5 rounded-md"
      style={{ background: good ? REV.accentBg : REV.redBg, color: good ? REV.accent : REV.red }}
      aria-label={`${fmtPct(delta.ratio)} (${fmtMoney(delta.diff)}) versus ${compareLabel}`}>
      <span aria-hidden>{arrow}</span>{fmtPct(delta.ratio)}
      <span className="font-bold" style={{ color: REV.textSoft }}>({fmtMoney(delta.diff)})</span>
    </span>
  );
}

// ── Sparkline ───────────────────────────────────────────────────────────────
export function Sparkline({ values, color = REV.accent, width = 96, height = 28 }: {
  values: number[]; color?: string; width?: number; height?: number;
}) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * (width - 2) + 1;
    const y = height - 2 - (v / max) * (height - 4);
    return `${x},${y}`;
  });
  return (
    <svg width={width} height={height} aria-hidden className="overflow-visible">
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" opacity={0.9} />
      <polygon points={`1,${height - 2} ${pts.join(" ")} ${width - 1},${height - 2}`} fill={color} opacity={0.12} />
    </svg>
  );
}

// Revenue cards clip their contents, so position help outside the card.
function placeTip(button: HTMLElement, tip: HTMLElement) {
  const anchor = button.getBoundingClientRect();
  tip.hidden = anchor.bottom < 0 || anchor.top > window.innerHeight;
  if (tip.hidden) return;
  const gap = 8;
  const left = anchor.left + (anchor.width - tip.offsetWidth) / 2;
  const above = anchor.top - tip.offsetHeight - gap;
  const top = above >= gap ? above : anchor.bottom + gap;
  tip.style.left = Math.max(gap, Math.min(left, window.innerWidth - tip.offsetWidth - gap)) + "px";
  tip.style.top = Math.max(gap, Math.min(top, window.innerHeight - tip.offsetHeight - gap)) + "px";
}

function useTipPosition(open: boolean, close: () => void) {
  const button = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!open) return;
    function place() {
      if (button.current && tip.current) placeTip(button.current, tip.current);
    }
    function dismiss(event: PointerEvent) {
      const target = event.target as Node;
      if (!button.current?.contains(target) && !tip.current?.contains(target)) close();
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("keydown", escape);
    };
  }, [open, close]);
  return { button, tip };
}

export function InfoTip({ text }: { text: string }) {
  const [mode, setMode] = useState<"hover" | "focus" | "pinned" | null>(null);
  const id = useId();
  const close = useCallback(() => setMode(null), []);
  const { button, tip } = useTipPosition(!!mode, close);
  return (
    <span className="relative inline-flex">
      <button ref={button} type="button" aria-label="How this is calculated" aria-describedby={mode ? id : undefined}
        className="inline-flex items-center justify-center size-6 -m-[5px] pointer-coarse:size-11 pointer-coarse:-m-[15px] rounded-full active:opacity-80 focus-visible:ring-2 focus-visible:ring-emerald-400"
        onPointerEnter={e => { if (e.pointerType === "mouse" && !mode) setMode("hover"); }}
        onPointerLeave={() => { if (mode === "hover") close(); }}
        onFocus={() => { if (!mode) setMode("focus"); }} onBlur={close}
        onClick={() => setMode(current => current === "pinned" ? null : "pinned")}>
        <span className="w-3.5 h-3.5 rounded-full text-[8px] font-black leading-none inline-flex items-center justify-center"
          style={{ background: REV.neutralBg, color: REV.textSoft }}>i</span>
      </button>
      {mode && createPortal(
        <span id={id} ref={tip} role="tooltip"
          className="fixed z-50 w-52 max-w-[calc(100vw-16px)] max-h-[calc(100dvh-16px)] overflow-y-auto px-2.5 py-2 rounded-lg text-[10px] font-medium leading-snug normal-case tracking-normal text-left"
          style={{ background: REV.overlay, border: `1px solid ${REV.panelBorderStrong}`, color: REV.textSoft, boxShadow: REV.shadow }}>
          {text}
        </span>, document.body)}
    </span>
  );
}

// ── Loading / empty states ──────────────────────────────────────────────────
export function Skeleton({ className = "h-4 w-24" }: { className?: string }) {
  return <div className={`rounded-md animate-pulse ${className}`} style={{ background: REV.inset }} />;
}

export function EmptyState({ message, hint }: { message: string; hint?: string }) {
  return (
    <div className="py-8 text-center">
      <p className="text-sm font-bold" style={{ color: REV.textSoft }}>{message}</p>
      {hint && <p className="text-xs mt-1" style={{ color: REV.textFaint }}>{hint}</p>}
    </div>
  );
}

// ── Section entrance (staggered, reduced-motion aware) ──────────────────────
export function Reveal({ children, delay = 0, id }: { children: ReactNode; delay?: number; id?: string }) {
  const reduced = useReducedMotion();
  return (
    <section id={id} className="scroll-mt-24"
      style={reduced ? undefined : { animation: `rev-rise 0.4s cubic-bezier(0.22,1,0.36,1) ${delay}ms both` }}>
      {children}
    </section>
  );
}

/** Keyframes used across the dashboard; rendered once by RevenueDashboard. */
export function RevStyles() {
  return (
    <style>{`
      @keyframes rev-rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
      @keyframes rev-draw { from { stroke-dashoffset: var(--rev-len, 1200); } to { stroke-dashoffset: 0; } }
      @keyframes rev-fade { from { opacity: 0; } to { opacity: 1; } }
      @media (prefers-reduced-motion: reduce) {
        .rev-canvas * { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
      }
    `}</style>
  );
}
