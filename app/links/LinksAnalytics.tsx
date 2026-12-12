"use client";

import { useEffect } from "react";

import { trackLink } from "./analytics";

export default function LinksAnalytics() {
  useEffect(() => {
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(() => trackLink());

      return () => window.cancelIdleCallback(id);
    }

    const timer = setTimeout(() => trackLink(), 0);

    return () => clearTimeout(timer);
  }, []);

  return null;
}
