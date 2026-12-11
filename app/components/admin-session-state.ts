"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AdminSessionFormPayload } from "./admin-session-form";
import {
  CLIENT_SESSION_STATUS_LABELS,
  type AdminClientSessionDTO,
  type ClientSessionStatus,
} from "@/lib/clientSessions";
import type { ClientSessionContactOption } from "@/lib/clientSessionContacts";
import { checkAuth } from "@/lib/adminAuth";
import {
  countPortalLogins,
  filterAdminPortalSessions,
  resolveAdminPortalSessionFocus,
  type PortalLoginFilter,
} from "@/lib/adminPortalSessionNavigation";
import { supabase } from "@/lib/supabase";
import { describeSyncResponse, syncChangedSessions, type SyncResponseBody } from "@/lib/timelineSync/report";
import { announceTimelineSync } from "@/lib/inquiryRevalidation";

type AdminSessionsResponse = {
  sessions?: AdminClientSessionDTO[];
  session?: AdminClientSessionDTO;
  error?: string;
};

type AdminSessionContactsResponse = {
  contacts?: ClientSessionContactOption[];
  error?: string;
};

export function useAdminSessions() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const appliedFocusKey = useRef<string | null>(null);
  const [sessions, setSessions] = useState<AdminClientSessionDTO[]>([]);
  const [contacts, setContacts] = useState<ClientSessionContactOption[]>([]);
  const [editing, setEditing] = useState<AdminClientSessionDTO | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [focusedSessionId, setFocusedSessionId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<ClientSessionStatus | "all">("all");
  const [loginFilter, setLoginFilter] = useState<PortalLoginFilter>("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusSaving, setStatusSaving] = useState<{
    id: string;
    status: ClientSessionStatus;
  } | null>(null);
  const [gmailSyncing, setGmailSyncing] = useState<string | null>(null);
  const [scanningInvoices, setScanningInvoices] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [previewEmail, setPreviewEmail] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;

    async function loadSessions() {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token && !checkAuth()) {
        router.replace("/login?next=/admin/sessions");
        return;
      }

      const authHeaders: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
      const [sessionsRes, contactsRes] = await Promise.all([
        fetch("/api/admin/sessions", { headers: authHeaders }),
        fetch("/api/admin/session-contacts", { headers: authHeaders }),
      ]);
      const json = await sessionsRes.json() as AdminSessionsResponse;
      const contactsJson = await contactsRes.json() as AdminSessionContactsResponse;

      if (!alive) return;
      if (!sessionsRes.ok) {
        setError(sessionsRes.status === 403 ? "Your Google account is not listed in admin_users yet." : json.error ?? "Could not load sessions.");
        setLoading(false);
        return;
      }

      setSessions(json.sessions ?? []);
      if (contactsRes.ok) setContacts(contactsJson.contacts ?? []);
      setLoading(false);
    }

    loadSessions().catch((err) => {
      console.error("[admin-sessions-dashboard]", err);
      if (alive) {
        setError("Could not load sessions.");
        setLoading(false);
      }
    });

    return () => { alive = false; };
  }, [router]);

  // Focus the first form field when the drawer opens.
  useEffect(() => {
    if (!drawerOpen) return;

    const frame = window.requestAnimationFrame(() => {
      const input = document.querySelector<HTMLInputElement>("[data-admin-session-primary]");
      input?.focus();
    });

    return () => window.cancelAnimationFrame(frame);
  }, [drawerOpen]);

  useEffect(() => {
    if (loading) return;
    const focusKey = searchParams.toString();
    if (appliedFocusKey.current === focusKey) return;

    const focus = resolveAdminPortalSessionFocus(sessions, searchParams);
    appliedFocusKey.current = focusKey;
    if (!focus.clientQuery) {
      setQuery("");
      setFocusedSessionId(null);
      return;
    }

    setQuery(focus.clientQuery);
    setFocusedSessionId(focus.sessionId);
    setStatusFilter("all");
    setLoginFilter("all");
  }, [loading, searchParams, sessions]);

  const filteredSessions = useMemo(() => {
    return filterAdminPortalSessions(sessions, {
      query,
      statusFilter,
      loginFilter,
      focusedSessionId,
    });
  }, [focusedSessionId, loginFilter, query, sessions, statusFilter]);

  const loginCounts = useMemo(() => countPortalLogins(sessions), [sessions]);

  async function getAuthHeaders(): Promise<HeadersInit> {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token && !checkAuth()) throw new Error("You are not signed in.");
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;
    return headers;
  }

  function openCreateDrawer() {
    setEditing(null);
    setDrawerOpen(true);
  }

  function openEditDrawer(session: AdminClientSessionDTO) {
    setEditing(session);
    setDrawerOpen(true);
  }

  function closeDrawer() {
    setDrawerOpen(false);
    setEditing(null);
  }

  async function saveSession(payload: AdminSessionFormPayload) {
    setSaving(true);
    setError(null);
    setMessage(null);

    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/sessions", {
        method: editing ? "PATCH" : "POST",
        headers,
        body: JSON.stringify(editing ? { ...payload, id: editing.id } : payload),
      });
      const json = await res.json() as AdminSessionsResponse;

      if (!res.ok || !json.session) {
        setError(json.error ?? "Could not save session.");
        return;
      }

      setSessions((prev) => {
        if (!editing) return [json.session!, ...prev];
        return prev.map((session) => session.id === json.session!.id ? json.session! : session);
      });
      setMessage(editing ? "Session updated." : "Session created.");
      closeDrawer();
    } catch (err) {
      console.error("[admin-sessions-dashboard] save", err);
      setError("Could not save session.");
    } finally {
      setSaving(false);
    }
  }

  async function updateSessionStatus(session: AdminClientSessionDTO, status: ClientSessionStatus) {
    setStatusSaving({ id: session.id, status });
    setError(null);
    setMessage(null);

    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/sessions", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          quickStatusUpdate: true,
          id: session.id,
          clientEmail: session.clientEmail,
          clientName: session.clientName,
          sessionType: session.sessionType,
          sessionDate: session.sessionDate,
          location: session.location,
          currentStatus: status,
        }),
      });
      const json = await res.json() as AdminSessionsResponse;

      if (!res.ok || !json.session) {
        setError(json.error ?? "Could not update session progress.");
        return;
      }

      setSessions((prev) => prev.map((item) => item.id === json.session!.id ? json.session! : item));
      setMessage(`Updated ${json.session.clientName || "client"} to ${CLIENT_SESSION_STATUS_LABELS[status]}.`);
    } catch (err) {
      console.error("[admin-sessions-dashboard] quick status", err);
      setError("Could not update session progress.");
    } finally {
      setStatusSaving(null);
    }
  }

  async function syncFromGmail(session: AdminClientSessionDTO) {
    setGmailSyncing(session.id);
    setError(null);
    setMessage(null);

    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/sessions/sync-gmail", {
        method: "POST",
        headers,
        body: JSON.stringify({ session_id: session.id }),
      });
      const json = await res.json() as { session?: AdminClientSessionDTO; message?: string; error?: string };

      if (!res.ok) {
        setError(json.error ?? "Gmail sync failed.");
        return;
      }

      if (json.session) {
        setSessions((prev) => prev.map((item) => item.id === json.session!.id ? json.session! : item));
      }
      setMessage(json.message ?? "Synced from Gmail.");
    } catch (err) {
      console.error("[admin-sessions-dashboard] gmail sync", err);
      setError("Gmail sync failed.");
    } finally {
      setGmailSyncing(null);
    }
  }

  async function scanSentEmails() {
    setScanningInvoices(true);
    setError(null);
    setMessage(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/sessions/sync-sent-invoices", {
        method: "POST",
        headers,
      });
      const json = await res.json() as SyncResponseBody;
      const outcome = describeSyncResponse(res.ok, json);
      // A partial run still saved what it found; its message says what is
      // incomplete. Only a run that could not look at all is an error.
      if (outcome.status === "failed") setError(outcome.message);
      else setMessage(outcome.message);
      announceTimelineSync();
      // Reload on failure too: a request that timed out may still have saved changes.
      if (outcome.status === "failed" || syncChangedSessions(json)) {
        // Reload sessions to reflect the new statuses
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        const authHeaders: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
        const sessionsRes = await fetch("/api/admin/sessions", { headers: authHeaders });
        if (sessionsRes.ok) {
          const sessionsJson = await sessionsRes.json() as AdminSessionsResponse;
          setSessions(sessionsJson.sessions ?? []);
        }
      }
    } catch (err) {
      console.error("[admin-sessions-dashboard] scanSentEmails", err);
      setError("Scan failed.");
    } finally {
      setScanningInvoices(false);
    }
  }

  async function deleteSession(session: AdminClientSessionDTO) {
    setDeletingId(session.id);
    setError(null);
    setMessage(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/sessions", {
        method: "DELETE",
        headers,
        body: JSON.stringify({ id: session.id }),
      });
      const json = await res.json() as { ok?: boolean; error?: string };
      if (!res.ok) { setError(json.error ?? "Could not delete session."); return; }
      setSessions((prev) => prev.filter((s) => s.id !== session.id));
      setMessage(`Deleted session for ${session.clientName || session.clientEmail}.`);
    } catch (err) {
      console.error("[admin-sessions-dashboard] delete", err);
      setError("Could not delete session.");
    } finally {
      setDeletingId(null);
    }
  }

  async function unlinkAccount(session: AdminClientSessionDTO) {
    setUnlinkingId(session.id);
    setError(null);
    setMessage(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/sessions", {
        method: "PATCH",
        headers,
        body: JSON.stringify({ id: session.id, clientEmail: session.clientEmail, unlinkAccount: true }),
      });
      const json = await res.json() as AdminSessionsResponse;
      if (!res.ok || !json.session) { setError(json.error ?? "Could not unlink account."); return; }
      setSessions((prev) => prev.map((s) => s.id === json.session!.id ? json.session! : s));
      setMessage(`Google account unlinked from ${session.clientName || session.clientEmail}.`);
    } catch (err) {
      console.error("[admin-sessions-dashboard] unlink", err);
      setError("Could not unlink account.");
    } finally {
      setUnlinkingId(null);
    }
  }

  async function updateSessionField(session: AdminClientSessionDTO, fields: Record<string, unknown>) {
    setError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/admin/sessions", {
        method: "PATCH",
        headers,
        body: JSON.stringify({ id: session.id, clientEmail: session.clientEmail, ...fields }),
      });
      const json = await res.json() as AdminSessionsResponse;
      if (!res.ok || !json.session) { setError(json.error ?? "Could not update session."); return; }
      setSessions((prev) => prev.map((s) => s.id === json.session!.id ? json.session! : s));
    } catch (err) {
      console.error("[admin-sessions-dashboard] updateField", err);
      setError("Could not update session.");
    }
  }

  function moveSession(id: string, direction: "up" | "down") {
    setSessions((prev) => {
      const index = prev.findIndex((s) => s.id === id);
      if (index === -1) return prev;
      const next = [...prev];
      const swapIndex = direction === "up" ? index - 1 : index + 1;
      if (swapIndex < 0 || swapIndex >= next.length) return prev;
      [next[index], next[swapIndex]] = [next[swapIndex], next[index]];
      return next;
    });
  }

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  return {
    loading, signOut, openCreateDrawer, scanSentEmails, scanningInvoices,
    error, message, query, setFocusedSessionId, setQuery,
    statusFilter, setStatusFilter, loginFilter, setLoginFilter, loginCounts,
    filteredSessions, sessions, openEditDrawer, setPreviewEmail, updateSessionStatus,
    statusSaving, gmailSyncing, syncFromGmail, deleteSession, unlinkAccount,
    updateSessionField, moveSession, deletingId, unlinkingId, drawerOpen,
    editing, closeDrawer, contacts, saving, saveSession,
    previewEmail,
  };
}
