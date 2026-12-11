"use client";

import { T } from "@/app/admin/adminTheme";
import {
  CLIENT_SESSION_STATUS_LABELS,
  CLIENT_SESSION_STATUS_VALUES,
  type ClientSessionStatus,
} from "@/lib/clientSessions";
import {
  PORTAL_LOGIN_FILTER_VALUES,
  type PortalLoginFilter,
} from "@/lib/adminPortalSessionNavigation";

type AdminSessionToolbarProps = {
  query: string;
  onQueryChange: (query: string) => void;
  statusFilter: ClientSessionStatus | "all";
  onStatusFilterChange: (status: ClientSessionStatus | "all") => void;
  loginFilter: PortalLoginFilter;
  onLoginFilterChange: (filter: PortalLoginFilter) => void;
  loginCounts: { loggedIn: number; notLoggedIn: number };
  shownCount: number;
  totalCount: number;
};

const DARK_INPUT = { background: T.inset, borderColor: T.border, color: T.ink } as const;
const FIELD_CLASS = "min-h-11 w-full min-w-0 rounded-lg border px-3 text-sm font-semibold outline-none";

function isPortalLoginFilter(value: string): value is PortalLoginFilter {
  return (PORTAL_LOGIN_FILTER_VALUES as readonly string[]).includes(value);
}

export default function AdminSessionToolbar({
  query,
  onQueryChange,
  statusFilter,
  onStatusFilterChange,
  loginFilter,
  onLoginFilterChange,
  loginCounts,
  shownCount,
  totalCount,
}: AdminSessionToolbarProps) {
  const loginLabels: Record<PortalLoginFilter, string> = {
    all: "All clients",
    logged_in: `Logged in (${loginCounts.loggedIn})`,
    not_logged_in: `Hasn't logged in yet (${loginCounts.notLoggedIn})`,
  };

  return (
    <div className="mb-4 rounded-xl border p-4" style={{ background: T.panel, borderColor: T.border }}>
      <div className="grid gap-3 md:grid-cols-[1fr_200px_230px]">
        <input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Search name, email, type, location, date..."
          aria-label="Search sessions"
          className={FIELD_CLASS}
          style={DARK_INPUT}
        />
        <select
          value={statusFilter}
          onChange={(event) => onStatusFilterChange(event.target.value as ClientSessionStatus | "all")}
          aria-label="Filter by stage"
          className={FIELD_CLASS}
          style={DARK_INPUT}
        >
          <option value="all">All statuses</option>
          {CLIENT_SESSION_STATUS_VALUES.map((status) => (
            <option key={status} value={status}>{CLIENT_SESSION_STATUS_LABELS[status]}</option>
          ))}
        </select>
        <select
          value={loginFilter}
          onChange={(event) => {
            if (isPortalLoginFilter(event.target.value)) onLoginFilterChange(event.target.value);
          }}
          aria-label="Filter by portal login"
          className={FIELD_CLASS}
          style={DARK_INPUT}
        >
          {PORTAL_LOGIN_FILTER_VALUES.map((value) => (
            <option key={value} value={value}>{loginLabels[value]}</option>
          ))}
        </select>
      </div>
      <p className="mt-2 text-[10px] font-bold uppercase tracking-[0.18em]" style={{ color: T.inkFaint, fontFamily: T.mono }}>
        {shownCount} of {totalCount} sessions
      </p>
    </div>
  );
}
