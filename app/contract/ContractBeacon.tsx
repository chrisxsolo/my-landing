"use client";
// Tells the studio the contract was opened, once per page load. A real
// browser has to run this, so link previews and scanners do not count.

import { useEffect } from "react";
import { signingStepUrl, type SigningLink } from "./signingApi";

export function ContractBeacon({ token, rehearsal }: SigningLink) {
  useEffect(() => {
    fetch(signingStepUrl({ token, rehearsal }, "viewed"), { method: "POST", keepalive: true, referrerPolicy: "no-referrer" }).catch(() => undefined);
  }, [token, rehearsal]);
  return null;
}
