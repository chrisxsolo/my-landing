import { useEffect, useState } from "react";
import type { DraftFormFields, Source } from "./saveBlogDraft";

interface Backup { form: DraftFormFields; version: string; imagesChanged: boolean }

function readBackup(key: string): Backup | null {
  if (typeof window === "undefined") return null;
  try {
    const data = sessionStorage.getItem(key);
    if (!data) return null;
    const saved = JSON.parse(data);
    const fields = ["title", "body", "slug", "meta_description", "meta_keywords", "seo_title", "published_at"];
    if (fields.every(k => typeof saved?.form?.[k] === "string") && Array.isArray(saved?.form?.sites) &&
      saved.form.sites.every((s: unknown) => typeof s === "string")) return saved;
  } catch (error) { console.error("[blog] Could not read text recovery", error); }
  return null;
}

// Keep one backup per editor in this tab. Never retain photos, URLs from
// private storage, or credentials. Only an explicit choice restores a copy.
export function useEditorRecovery(source: Source, form: DraftFormFields, imagesChanged: boolean, dirty: boolean, busy: boolean) {
  const key = "draft_blog_" + (source?.id ?? "new");
  const version = source && "revision" in source ? String(source.revision) : source?.content_modified_at ?? source?.updated_at ?? "";
  const [backup, setBackup] = useState<Backup | null>(() => readBackup(key));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (backup || !dirty) return;
    try {
      sessionStorage.setItem(key, JSON.stringify({ version, form, imagesChanged }));

    } catch (err) {
      console.error("[blog] Text recovery unavailable", err);
      queueMicrotask(() => setFailed(true));
    }
  }, [form, key, version, backup, imagesChanged, dirty]);
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy]);
  function clear() {
    try { sessionStorage.removeItem(key); }
    catch (error) { console.error("[blog] Could not remove text recovery", error); }
    setBackup(null);
  }
  return { backup, clear, failed, stale: !!backup && version !== backup.version };
}
