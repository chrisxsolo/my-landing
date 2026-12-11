import type { ReactNode } from "react";
import { C } from "@/lib/colors";

export function JourneyNavigation({ href, children }: { href?: string; children?: ReactNode }) {
  return <nav aria-label="Your session" className="doc-card sxs-no-print">
    <a href={href || "/dashboard"} className="underline text-sm" style={{ color: C.document.ink }}>← Back to your session</a>
    {children && <div className="mt-4">{children}</div>}
  </nav>;
}
