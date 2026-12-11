import Link from "next/link";
import { useRef, type ReactNode } from "react";
import { T } from "./adminTheme";
import { BUSINESS_TABS, TOOL_TABS, navItem, type Tab } from "./adminTabs";
import { WEBSITE_NAV_GROUPS } from "./AdminWebsiteNavigation";
import s from "./studio-navigation.module.css";

const groups = [
  { label: "Client work", items: (["home", ...BUSINESS_TABS] as const).map(navItem) },
  ...WEBSITE_NAV_GROUPS.map(group => ({ label: group.label, items: group.items.map(item => ({ t: item.tab, label: item.label })) })),
  { label: "Tools", items: TOOL_TABS.map(navItem) },
];

export function MobileStudioNavigation({ tab, onNavigate, onSearch, onSignOut, followUps }: {
  tab: Tab; onNavigate: (tab: Tab) => void; onSearch: () => void; onSignOut: () => void; followUps: ReactNode;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  function close() {
    if (menu.current) {
      menu.current.open = false;
      menu.current.querySelector("summary")?.focus();
    }
  }
  return <nav aria-label="Admin navigation" className={s.mobile} style={{ background: T.page, color: T.ink, borderColor: T.border }}>
    <details ref={menu} onKeyDown={event => { if (event.key === "Escape") close(); }}
      onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}>
      <summary><span>Workspace</span> {navItem(tab).label} <span aria-hidden="true">⌄</span></summary>
      <div className={s.menu} style={{ background: T.panelSolid, borderColor: T.controlBorder }}>
        {groups.map(group => <section key={group.label}>
          <h2 style={{ color: T.inkSoft }}>{group.label}</h2>
          <div className={s.menuLinks}>{group.items.map(item => <button key={item.t} type="button"
            aria-current={item.t === tab ? "page" : undefined}
            style={{ color: item.t === tab ? T.action : T.ink }}
            onClick={() => { close(); onNavigate(item.t); }}>{item.label}</button>)}</div>
        </section>)}
        <div className={s.menuLinks}>{followUps}<Link href="/admin/content-engine">Content Engine</Link>
          <button type="button" onClick={() => { close(); onSignOut(); }}>Sign out</button>
        </div>
      </div>
    </details>
    <button type="button" aria-label="Search tabs, actions and clients" onClick={onSearch}>Search</button>
  </nav>;
}

const workspaces = [
  { label: "Sessions", href: "/admin/sessions", icon: "M4 6h16v14H4z M8 3v6m8-6v6M4 11h16" },
  { label: "Galleries", tab: "galleries", icon: "M3 5h18v14H3z M4 17l5-5 3 3 3-4 6 6 M7 9h1" },
  { label: "Contracts", tab: "contracts", icon: "M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8m-8 4h5" },
  { label: "Invoices", tab: "invoices", icon: "M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z M8 8h8m-8 4h8" },
] as const;

export function StudioWorkspaces({ onTab }: { onTab: (tab: Tab) => void }) {
  return <nav className={s.workspaces} aria-label="Manage client work" style={{ borderColor: T.border }}>
    {workspaces.map(item => <Link key={item.label} href={"tab" in item ? `/admin?tab=${item.tab}` : item.href}
      onNavigate={"tab" in item ? () => onTab(item.tab) : undefined} style={{ color: T.ink }}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={T.action} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
        <path d={item.icon} />
      </svg>
      {item.label}<span aria-hidden="true">→</span>
    </Link>)}
  </nav>;
}
