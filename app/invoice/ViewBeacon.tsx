"use client";
// Tells the studio the invoice was opened, once per page load. A real
// browser has to run this, so link previews and scanners do not count.

import { useEffect } from "react";

export function ViewBeacon({ token }: { token: string }) {
  useEffect(() => {
    fetch(`/api/invoice/${token}/viewed`, { method: "POST", keepalive: true, referrerPolicy: "no-referrer" }).catch(() => undefined);
  }, [token]);
  return null;
}
