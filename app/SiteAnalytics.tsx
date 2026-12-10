"use client";
// Vercel Analytics for the public site. Pages opened with a private client
// link (/invoice/<token>, and later /contract and /booking) are never
// reported: the address itself is the client's access, so it must not be
// copied into an analytics service.

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";

const PRIVATE_PATHS = /^\/(?:invoice|contract|booking|gallery)\//;

export function isPrivateClientPath(url: string): boolean {
  try {
    return PRIVATE_PATHS.test(new URL(url, "https://www.soloxsnaps.com").pathname);
  } catch {
    return true;
  }
}

const dropPrivatePages = (event: BeforeSendEvent) => (isPrivateClientPath(event.url) ? null : event);

export function SiteAnalytics() {
  return <Analytics beforeSend={dropPrivatePages} />;
}
