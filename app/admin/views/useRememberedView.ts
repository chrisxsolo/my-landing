"use client";
import { useCallback, useEffect, useRef, useState } from "react";

type Values = Record<string, string>;
type Allowed<T> = Partial<Record<keyof T, readonly string[]>>;
export interface SavedView<T> { id: string; name: string; value: T }
const STORAGE_PREFIX = "draft_admin_view_";
const MAX_VIEWS = 20;

function sanitize<T extends Values>(value: unknown, defaults: T, allowed: Allowed<T>): T {
  const source = value && typeof value === "object" ? value as Values : {};
  return Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => {
    const candidate = source[key];
    const valid = typeof candidate === "string" && candidate.length <= 500 && (!allowed[key] || allowed[key]?.includes(candidate));
    return [key, valid ? candidate : fallback];
  })) as T;
}

export function useRememberedView<T extends Values>(scope: string, defaults: T, allowed: Allowed<T> = {}) {
  const config = useRef({ defaults, allowed });
  const [view, setView] = useState<T>(defaults);
  const [savedViews, setSavedViews] = useState<SavedView<T>[]>([]);
  const [loadedScope, setLoadedScope] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const ready = loadedScope === scope;
  useEffect(() => {
    const { defaults: initial, allowed: options } = config.current;
    try {
      const raw = localStorage.getItem(STORAGE_PREFIX + scope);
      const stored = raw ? JSON.parse(raw) : {};
      setView(sanitize(stored?.view, initial, options));
      const saved = Array.isArray(stored?.savedViews) ? stored.savedViews : [];
      setSavedViews(saved.filter((item: SavedView<T>) => item && typeof item.id === 'string' && typeof item.name === 'string')
        .slice(0, MAX_VIEWS).map((item: SavedView<T>) => ({ id: item.id, name: item.name.slice(0, 60), value: sanitize(item.value, initial, options) })));
    } catch (error) {
      console.error('[admin views] Could not restore preferences', error);
      setStorageError('Saved views could not be restored in this browser.');
    }
    setLoadedScope(scope);
  }, [scope]);
  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(STORAGE_PREFIX + scope, JSON.stringify({ view, savedViews })); }
    catch (error) {
      console.error('[admin views] Could not save preferences', error);
      queueMicrotask(() => setStorageError('Your browser could not remember these filters.'));
    }
  }, [ready, scope, view, savedViews]);
  const applyView = useCallback((value: T) => setView(sanitize(value, config.current.defaults, config.current.allowed)), []);
  const saveView = (name: string) => {
    const trimmed = name.trim().slice(0, 60);
    if (!trimmed) return;
    setSavedViews((current) => [...current.filter((item) => item.name !== trimmed), { id: crypto.randomUUID(), name: trimmed, value: { ...view } }].slice(-MAX_VIEWS));
  };
  const deleteView = (id: string) => setSavedViews((current) => current.filter((item) => item.id !== id));
  return { view, setView, savedViews, saveView, deleteView, applyView, ready, storageError };
}
