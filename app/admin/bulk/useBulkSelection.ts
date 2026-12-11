"use client";
import { useEffect, useState } from "react";

export function useBulkSelection<Row extends { id: string }>(rows: Row[], scope: string) {
  const [selection, setSelection] = useState({ scope, ids: [] as string[] });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [busy]);
  // Changing search/status must not leave hidden records selected, even if the user comes back.
  if (selection.scope !== scope) setSelection({ scope, ids: [] });
  const ids = new Set(selection.scope === scope ? selection.ids : []);
  const selected = rows.filter(row => ids.has(row.id));
  const setIds = (next: string[]) => setSelection({ scope, ids: next });
  return {
    busy, setBusy,
    selected,
    has: (id: string) => selected.some(row => row.id === id),
    toggle: (id: string) => setIds(ids.has(id) ? [...ids].filter(value => value !== id) : [...ids, id]),
    selectAll: () => setIds(rows.map(row => row.id)),
    clear: () => setIds([]),
    remove: (done: string[]) => setSelection(current => current.scope === scope ? { ...current, ids: current.ids.filter(id => !done.includes(id)) } : current),
  };
}

export type BulkSelection<Row extends { id: string }> = ReturnType<typeof useBulkSelection<Row>>;
