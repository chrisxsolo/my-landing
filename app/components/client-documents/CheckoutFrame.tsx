"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

export function CheckoutFrame({ title, invoiceNumber, onBack, children, active }: {
  active: boolean; title: string; invoiceNumber: number; onBack: () => void; children: React.ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const back = useRef(onBack);
  useEffect(() => { back.current = onBack; }, [onBack]);
  useEffect(() => {
    if (!active) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const siblings = Array.from(document.body.children).filter((node): node is HTMLElement => node instanceof HTMLElement && node !== root.current);
    const old = siblings.map((node) => node.inert);
    siblings.forEach((node) => { node.inert = true; });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      siblings.forEach((node, index) => { node.inert = old[index]; });
      document.body.style.overflow = overflow;
      previouslyFocused?.focus();
    };
  }, [active]);
  useEffect(() => {
    if (!active) return;
    const focused = document.activeElement;
    // A report's confirmation or error owns focus when it changes the title.
    if (root.current?.contains(focused) && focused?.matches('[role="status"], [role="alert"]')) return;
    heading.current?.focus();
    root.current?.scrollTo?.(0, 0);
  }, [title, active]);
  return createPortal(<div ref={root} className="doc-root doc-checkout" hidden={!active} role="dialog" aria-modal="true" aria-labelledby="checkout-heading"
    onKeyDown={(event) => {
      if (event.key === "Escape") { event.preventDefault(); back.current(); }
      if (event.key !== "Tab") return;
      const nodes = Array.from(root.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), textarea, [tabindex="0"]') ?? []).filter((node) => !node.closest("[hidden]"));
      const first = nodes[0], last = nodes.at(-1);
      if (event.shiftKey && (document.activeElement === first || document.activeElement === heading.current)) { event.preventDefault(); last?.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }}>
    <button className="doc-back" onClick={onBack} aria-label={`Back · Invoice #${invoiceNumber}`}><span aria-hidden>←</span> Invoice #{invoiceNumber}</button>
    <div className="doc-checkout-main"><h2 ref={heading} tabIndex={-1} id="checkout-heading">{title}</h2>{children}</div>
  </div>, document.body);
}
