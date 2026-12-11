"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import album from "../Album.module.css";

type Spread = { id: string; children: ReactNode };
type CoverState = { last: Spread | null; remember: (spread: Spread) => void };
const CoverContext = createContext<CoverState | null>(null);

// The layout survives both category routes and school query changes. Retain
// only the last decoded pair, never the entire gallery or its controls.
export function CoverProvider({ children }: { children: ReactNode }) {
  const [last, remember] = useState<Spread | null>(null);
  return <CoverContext.Provider value={{ last, remember }}>{children}</CoverContext.Provider>;
}

export default function PortfolioSpread({ id, children }: Spread) {
  const { last, remember } = useContext(CoverContext)!;
  const current = useRef<HTMLDivElement>(null);
  const outgoing = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!current.current || last?.id === id) return;
    const photos = Array.from(current.current.querySelectorAll("img"));
    const previous = outgoing.current;
    let cancelled = false;
    let fade: Animation | undefined;

    async function reveal() {
      // A failed request must not leave the old category permanently visible.
      await Promise.allSettled(photos.map(image => image.decode()));
      if (cancelled) return;
      if (previous && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        fade = previous.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 320, easing: "ease-in-out", fill: "forwards",
        });
        fade.onfinish = () => remember({ id, children });
      } else {
        remember({ id, children });
      }
    }
    void reveal();
    return () => {
      cancelled = true;
      fade?.cancel();
    };
  }, [children, id, last, remember]);

  return (
    <div className={album.stage}>
      <div key={id} className={album.spread} ref={current}>{children}</div>
      {last && last.id !== id && (
        <div className={album.outgoing} ref={outgoing} aria-hidden="true">
          <div className={album.spread}>{last.children}</div>
        </div>
      )}
    </div>
  );
}
