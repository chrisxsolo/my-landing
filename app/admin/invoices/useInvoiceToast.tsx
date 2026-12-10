"use client";

import { useCallback, useEffect, useState } from "react";
import { T } from "./editorTheme";

/** Keep feedback visible above the full-window invoice workspace. */
export function useInvoiceToast(parentToast: (message: string, ok?: boolean) => void) {
  const [toast, setToast] = useState<{ message: string; ok: boolean } | null>(null);
  const showToast = useCallback((message: string, ok = true) => {
    setToast({ message, ok });
    parentToast(message, ok);
  }, [parentToast]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(timer);
  }, [toast]);
  const notice = toast && <div role="status" aria-live="polite" className="fixed bottom-6 left-1/2 z-50 max-w-[calc(100%-2rem)] -translate-x-1/2 border px-5 py-3 text-sm"
    style={{ background: T.panel, color: T.ink, borderColor: toast.ok ? T.greenBorder : T.redBorder, boxShadow: T.shadowHover }}>{toast.message}</div>;
  return { showToast, notice };
}
