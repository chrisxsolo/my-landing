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

const INPUT_STYLE = { background: T.inset, borderColor: T.border, color: T.ink } as const;
const FIELD_CLASS = "min-h-11 w-full min-w-0 rounded-lg border px-3 text-sm";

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
    <div className="mb-3 border-t pt-5" style={{ borderColor: T.border }}>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_175px_200px]">
        <input type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Search clients or sessions…"
          aria-label="Search sessions"
          className={`${FIELD_CLASS} col-span-2 md:col-auto`}
          style={INPUT_STYLE}
        />
        <select
          value={statusFilter}
          onChange={(event) => onStatusFilterChange(event.target.value as ClientSessionStatus | "all")}
          aria-label="Filter by stage"
          className={FIELD_CLASS}
          style={INPUT_STYLE}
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
          style={INPUT_STYLE}
        >
          {PORTAL_LOGIN_FILTER_VALUES.map((value) => (
            <option key={value} value={value}>{loginLabels[value]}</option>
          ))}
        </select>
      </div>
      <p aria-live="polite" className="mt-5 text-xs" style={{ color: T.inkFaint, fontFamily: T.mono }}>
        {shownCount === totalCount ? shownCount : `${shownCount} of ${totalCount}`} {totalCount === 1 ? "session" : "sessions"}
      </p>
    </div>
  );
}
