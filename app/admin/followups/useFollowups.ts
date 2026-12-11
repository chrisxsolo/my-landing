"use client";
import { useCallback, useEffect, useState } from "react";
import { useAdminAuthed } from "@/lib/adminAuth";
import type { FollowupPreview, PolicyInput } from "@/lib/followups/types";
async function request(method = "GET", input?: PolicyInput) {
  const response = await fetch("/api/admin/followups", { method, cache: "no-store",
    headers: { "Content-Type": "application/json" }, ...(input ? { body: JSON.stringify(input) } : {}) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Follow-up settings could not be loaded.");
  return data;
}
export function useFollowups() {
  const authed = useAdminAuthed();
  const [data, setData] = useState<FollowupPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ message: string; ok: boolean } | null>(null);
  const showToast = useCallback((message: string, ok = true) => setToast({ message, ok }), []);
  const refresh = useCallback(async () => {
    setBusy(true);
    try { setData(await request()); }
    catch (error) { console.error("[followups] load failed", error); showToast(error instanceof Error ? error.message : "Could not load follow-ups.", false); }
    finally { setBusy(false); }
  }, [showToast]);
  useEffect(() => { if (authed) void refresh(); }, [authed, refresh]);
  async function save(policy: PolicyInput) {
    setBusy(true);
    try {
      await request("PATCH", policy);
      setData(await request());
      showToast(policy.enabled ? "Schedule enabled. It sends automatically through Gmail for documents enrolled after activation." : "Schedule paused.");
    } catch (error) { console.error("[followups] save failed", error); showToast(error instanceof Error ? error.message : "Could not save the schedule.", false); }
    finally { setBusy(false); }
  }
  return { data, busy, toast, refresh, save };
}
