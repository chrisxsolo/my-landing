"use client";

import { createContext, useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { editorPaperStyle } from "./editorTheme";
import styles from "./invoiceWorkspace.module.css";

export const InvoiceLightTheme = createContext(false);

/** Escape the admin's transformed column and legacy dark CSS, including its portals. */
export function InvoiceWorkspace({ children }: { children: ReactNode }) {
  const surface = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const overflow = document.body.style.overflow;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const siblings = [...document.body.children].filter(node => node instanceof HTMLElement && node !== surface.current && !node.matches('[data-invoice-theme="light"]')) as HTMLElement[];
    const previous = siblings.map(node => node.inert);
    siblings.forEach(node => { node.inert = true; });
    document.body.style.overflow = "hidden";
    surface.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      siblings.forEach((node, index) => { node.inert = previous[index]; });
      opener?.focus();
    };
  }, []);
  if (typeof document === "undefined") return null;
  return createPortal(<InvoiceLightTheme.Provider value={true}>
    <div ref={surface} tabIndex={-1} data-invoice-workspace data-invoice-theme="light" className={styles.workspace} style={editorPaperStyle}>
      {children}
    </div>
  </InvoiceLightTheme.Provider>, document.body);
}
