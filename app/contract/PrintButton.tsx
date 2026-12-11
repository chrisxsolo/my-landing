"use client";
// Prints the agreement from the browser. The page's print styles leave out
// everything but the agreement and its signatures.

export function PrintButton({ className, style, icon = false }: { className?: string; style?: React.CSSProperties; icon?: boolean }) {
  return <button type="button" onClick={() => window.print()} className={className} style={style} aria-label="Print" title="Print">
    {icon && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M6 9V3h9l3 3v3M6 18H3V9h18v9h-3M6 14h12v8H6zM15 3v4h3" /><circle cx="18" cy="12" r=".7" /></svg>}<span>Print</span>
  </button>;
}
