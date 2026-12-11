"use client";

import Link, { useLinkStatus } from "next/link";
import { createContext, useContext, useEffect, useRef, type ReactNode, type RefObject } from "react";
import album from "../Album.module.css";

const FilterFocus = createContext<RefObject<string | null> | null>(null);

export function FilterFocusProvider({ children }: { children: ReactNode }) {
  const destinationRef = useRef<string | null>(null);
  return <FilterFocus.Provider value={destinationRef}>{children}</FilterFocus.Provider>;
}

function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <span className={album.pending} aria-hidden="true" /> : null;
}

type Props = {
  href: string;
  children: ReactNode;
  className: string;
  "aria-current"?: "page" | "true";
  prefetch?: boolean;
};

export default function FilterLink({ children, ...props }: Props) {
  const destinationRef = useContext(FilterFocus)!;
  const link = useRef<HTMLAnchorElement>(null);
  const active = props["aria-current"];

  // Only restore keyboard focus lost when the route replaced the filter row.
  useEffect(() => {
    if (!active || destinationRef.current !== props.href) return;
    destinationRef.current = null;
    if (document.activeElement === document.body) link.current?.focus({ preventScroll: true });
  }, [active, destinationRef, props.href]);

  function onNavigate() {
    destinationRef.current = link.current?.matches(":focus-visible") ? props.href : null;
  }

  return (
    <Link ref={link} scroll={false} onNavigate={onNavigate} {...props}>
      {children}
      <Pending />
    </Link>
  );
}
