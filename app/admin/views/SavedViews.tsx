"use client";
import { useId, useState } from "react";
import { T } from "../adminTheme";
import { C } from "@/lib/colors";
import type { SavedView } from "./useRememberedView";
interface Props<V extends Record<string, string>> {
  light?: boolean;
  state: { view: V; savedViews: SavedView<V>[]; saveView: (name: string) => void; deleteView: (id: string) => void; applyView: (value: V) => void; storageError?: string | null };
  presets: { name: string; value: V }[];
}
export function SavedViews<V extends Record<string, string>>({ state, presets, light = false }: Props<V>) {
  const colors = light ? { ...C.document, amber: C.document.accent } : T;
  const [name, setName] = useState('');
  const inputId = useId();
  return <div className="space-y-2 px-4 py-3" style={{ borderBottom: `1px solid ${colors.border}` }}>
    <div className="flex flex-wrap items-center gap-2" aria-label="Saved views">
      <span className="text-xs font-semibold" style={{ color: colors.inkSoft }}>Views</span>
      {presets.map((preset) => <button key={preset.name} type="button" onClick={() => state.applyView(preset.value)} className="rounded-full border px-3 py-1.5 text-xs" style={{ color: colors.ink, borderColor: colors.borderStrong }}>{preset.name}</button>)}
      {state.savedViews.map((saved) => <span key={saved.id} className="inline-flex rounded-full border" style={{ borderColor: colors.borderStrong }}>
        <button type="button" className="px-3 py-1.5 text-xs" onClick={() => state.applyView(saved.value)} style={{ color: colors.amber }}>{saved.name}</button>
        <button type="button" className="px-2 text-sm" style={{ color: colors.inkSoft }} aria-label={`Delete saved view ${saved.name}`} onClick={() => state.deleteView(saved.id)}>×</button>
      </span>)}
    </div>
    <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => { event.preventDefault(); state.saveView(name); setName(''); }}>
      <label htmlFor={inputId} className="text-xs" style={{ color: colors.inkSoft }}>Name this view</label>
      <input id={inputId} maxLength={60} value={name} onChange={(event) => setName(event.target.value)} placeholder="Name this view" className="min-w-0 rounded-lg border px-3 py-1.5 text-xs placeholder:text-inherit placeholder:opacity-60" style={{ color: colors.ink, background: colors.inset, borderColor: colors.border }} />
      <button type="submit" disabled={!name.trim()} className="rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-40" style={{ color: colors.ink, background: colors.inset }}>Save current view</button>
      <span className="text-xs" style={{ color: colors.inkFaint }}>Remembered in this browser</span>
    </form>
    {state.storageError && <p role="status" className="text-xs" style={{ color: colors.amber }}>{state.storageError}</p>}
  </div>;
}
