"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { DEFAULT_NAV_CONFIG, type NavConfig, type NavGroup } from "@/lib/navConfig";
import { useEffect, useRef, useState } from "react";
import chrome from "./public-chrome.module.css";
import styles from "./draft.module.css";

const links = [
  { label: "Home", href: "/" },
  { label: "About", href: "/about" },
  { label: "Sessions", href: "/pricing" },
  { label: "Locations", href: "/bay-area-locations" },
  { label: "Blog", href: "/blog" },
];
const guides = [
  { label: "Graduation guide", href: "/grad-guide" },
  { label: "Couples guide", href: "/couples-guide" },
  { label: "Family guide", href: "/family-guide" },
  { label: "Portrait guide", href: "/portrait-guide" },
];

const designNav: NavConfig = {
  primary: [
    ...links.slice(0, 4).map((link) => ({ ...link, id: link.href, type: "link" as const, visible: true })),
    { id: "guides", type: "group", label: "Guides", href: null, visible: true, children: guides.map((link) => ({ ...link, id: link.href })) },
    { ...links[4], id: "blog", type: "link", visible: true },
  ],
  clientLogin: DEFAULT_NAV_CONFIG.clientLogin,
  cta: DEFAULT_NAV_CONFIG.cta,
};

function GuideMenu({ onNavigate, group }: { onNavigate: () => void; group: NavGroup }) {
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    // Collapsing an in-flow group on pointerdown moves the next link under the finger.
    const close = (event: MouseEvent) => {
      if (details.current && !details.current.contains(event.target as Node)) details.current.open = false;
    };
    document.addEventListener("click", close, true);
    return () => document.removeEventListener("click", close, true);
  }, []);
  return (
    <details ref={details} className={styles.guideMenu} onKeyDown={(event) => {
      if (event.key === "Escape" && details.current) {
        details.current.open = false;
        details.current.querySelector("summary")?.focus();
      }
    }}>
      <summary>{group.label} <span aria-hidden="true">⌄</span></summary>
      <div>{group.href && <Link prefetch={false} href={group.href} onClick={() => { onNavigate(); if (details.current) details.current.open = false; }}>Explore {group.label.toLowerCase()}</Link>}{group.children.map((link) => <Link prefetch={false} key={link.href} href={link.href} onClick={() => { onNavigate(); if (details.current) details.current.open = false; }}>{link.label}</Link>)}</div>
    </details>
  );
}

export default function PublicHeader({ config = designNav }: { config?: NavConfig }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <header className={`${styles.header} ${chrome.header}`} onKeyDown={(event) => {
      if (event.key === "Escape" && open) { setOpen(false); toggle.current?.focus(); }
    }}>
      <Link prefetch={false} className={styles.brand} href="/" aria-label="SoloXSnaps home">SoloXSnaps</Link>
      <button ref={toggle} className={styles.menuToggle} aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="site-navigation" onClick={() => setOpen(!open)}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
          <path d={open ? "M6 6l12 12M6 18L18 6" : "M4 6h16M4 12h16M4 18h16"} />
        </svg>
      </button>
      <nav id="site-navigation" aria-label="Main navigation" className={`${styles.nav} ${open ? styles.navOpen : ""}`}>
        {config.primary.filter((item) => item.visible).map((item) => item.type === "group"
          ? <GuideMenu key={item.id} group={item} onNavigate={() => setOpen(false)} />
          : <Link prefetch={false} key={item.id} href={item.href} aria-current={pathname === item.href ? "page" : undefined} onClick={() => setOpen(false)}>{item.label}</Link>)}
        {config.clientLogin.visible && <Link prefetch={false} href={config.clientLogin.href} onClick={() => setOpen(false)}>{config.clientLogin.label}</Link>}
        {config.cta.visible && <Link prefetch={false} href={config.cta.href} onClick={() => setOpen(false)} className={styles.button}>{config.cta.label}</Link>}
      </nav>
    </header>
  );
}
