"use client";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { C } from "@/lib/colors";
import s from "./gallery.module.css";
import controls from "./controls.module.css";
export { s };
const D = C.document;
export const galleryTheme = {
  "--g-panel": D.panel,
  "--g-ink": D.ink,
  "--g-muted": D.inkFaint,
  "--g-border": D.border,
  "--g-inset": D.inset,
  "--g-red": D.red,
  "--g-error-bg": D.redBg,
  "--g-overlay": C.modalOverlay,
  "--g-shadow": C.proShadow,
} as CSSProperties;
export type Toast = (message: string, success?: boolean) => void;
export function Shell({ children }: { children: ReactNode }) {
  return (
    <div data-admin-theme="light" className={`${s.shell} ${controls.controls}`} style={galleryTheme}>
      {children}
    </div>
  );
}
export function Field({
  label,
  children,
  full = false,
}: {
  label: string;
  children: ReactNode;
  full?: boolean;
}) {
  return (
    <label className={`${s.field} ${full ? s.full : ""}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}
export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  }, [close]);
  useEffect(() => {
    const prior = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
      if (event.key !== "Tab") return;
      const items = ref.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]',
      );
      if (!items?.length) return;
      const first = items[0],
        last = items[items.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first ||
          document.activeElement === ref.current)
      ) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handler);
    return () => {
      document.removeEventListener("keydown", handler);
      document.body.style.overflow = overflow;
      prior?.focus();
    };
  }, []);
  return (
    <div className={s.overlay} style={galleryTheme}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={ref}
        tabIndex={-1}
        className={s.modal}
      >
        <div className={s.top}>
          <h2>{title}</h2>
          <button
            aria-label="Close dialog"
            className={s.button}
            onClick={close}
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
