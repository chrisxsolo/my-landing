"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Shared dismissal for overlay menus. Leave activation to native buttons and links. */
export function ActionMenu({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function dismissOutside(event: Event) {
      const menu = ref.current;
      if (!menu?.open || event.composedPath().includes(menu)) return;
      // WebKit can focus a scrollable ancestor between mousedown and click on a link.
      if (event.type === "focusin" && event.target instanceof Element && event.target.contains(menu)) return;
      menu.open = false;
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    document.addEventListener("focusin", dismissOutside, true);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside, true);
      document.removeEventListener("focusin", dismissOutside, true);
    };
  }, []);

  function close() {
    const menu = ref.current;
    if (!menu?.open) return;
    menu.open = false;
    menu.querySelector("summary")?.focus({ preventScroll: true });
  }

  return <details ref={ref} className={className} onKeyDown={event => {
    if (event.key === "Escape") close();
  }} onClick={event => {
    if (event.target instanceof Element && event.target.closest("button:enabled, a[href]")) close();
  }}>
    {children}
  </details>;
}
