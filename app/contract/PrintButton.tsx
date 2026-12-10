"use client";
// Prints the agreement from the browser. The page's print styles leave out
// everything but the agreement and its signatures.

export function PrintButton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <button type="button" onClick={() => window.print()} className={className} style={style}>Print</button>;
}
