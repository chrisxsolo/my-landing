import type { ReactNode } from "react";
import { T } from "../adminTheme";
import { Button } from "./ui";

export function DocumentListHeader({ title, createLabel, onNew, children }: {
  title: string; createLabel: string; onNew: () => void; children: ReactNode;
}) {
  return <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
    <h1 className="text-3xl leading-tight md:text-4xl" style={{ color: T.ink, fontFamily: T.display }}>{title}</h1>
    <div className="flex items-center gap-2">
      <details className="relative" onKeyDown={event => {
        if (event.key === "Escape") {
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }
      }} onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }}>
        <summary aria-label={`${title} tools`} className="cursor-pointer rounded-lg border px-3 py-2 text-sm font-semibold" style={{ color: T.inkSoft, borderColor: T.borderStrong }}>Tools</summary>
        <div className="absolute right-0 z-20 mt-2 grid w-44 gap-1 rounded-xl border p-2 [&>*]:text-left" style={{ background: T.panelSolid, borderColor: T.borderStrong, boxShadow: T.shadowHover }}>
          {children}
        </div>
      </details>
      <Button className="hidden sm:inline-flex" kind="primary" onClick={onNew}>{createLabel}</Button>
    </div>
  </header>;
}

export function DocumentMetrics({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border lg:grid-cols-4" style={{ background: T.rowBorder, borderColor: T.border }}>{children}</div>;
}

export function DocumentMetric({ label, value, detail, color = T.ink }: {
  label: string; value: string | number; detail: string; color?: string;
}) {
  return <div className="min-w-0 px-3 py-2 md:px-4 md:py-3" style={{ background: T.panelSolid }}>
    <p className="text-xs font-medium" style={{ color: T.inkSoft }}>{label}</p>
    <p className="mt-1 text-xl leading-none tabular-nums md:text-3xl" style={{ color, fontFamily: T.display }}>{value}</p>
    <p className="sr-only lg:not-sr-only lg:mt-1 lg:text-xs" style={{ color: T.inkFaint }}>{detail}</p>
  </div>;
}
