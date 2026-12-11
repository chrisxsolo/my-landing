"use client";

import Link from "next/link";
import AdminSessionDrawer from "@/app/components/admin-session-drawer";
import AdminSessionForm from "@/app/components/admin-session-form";
import AdminSessionTable from "@/app/components/admin-session-table";
import AdminSessionToolbar from "@/app/components/admin-session-toolbar";
import ClientPortalPreview from "@/app/admin/ClientPortalPreview";
import { T } from "@/app/admin/adminTheme";
import { useAdminSessions } from "./admin-session-state";

const FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400..900;1,9..144,400..900&family=IBM+Plex+Mono:wght@400;500;600&display=swap";

export default function AdminSessionsDashboard() {
  const {
    loading, signOut, openCreateDrawer, scanSentEmails, scanningInvoices,
    error, message, query, setFocusedSessionId, setQuery,
    statusFilter, setStatusFilter, loginFilter, setLoginFilter, loginCounts,
    filteredSessions, sessions, openEditDrawer, setPreviewEmail, updateSessionStatus,
    statusSaving, gmailSyncing, syncFromGmail, deleteSession, unlinkAccount,
    updateSessionField, moveSession, deletingId, unlinkingId, drawerOpen,
    editing, closeDrawer, contacts, saving, saveSession,
    previewEmail,
  } = useAdminSessions();

  if (loading) {
    return (
      <main className="relative min-h-screen px-5 py-8" style={{ background: T.page }}>
        <link rel="stylesheet" href={FONTS_URL} />
        <div className="pointer-events-none absolute inset-0" style={{ background: T.canvasGlow }} />
        <div className="relative mx-auto max-w-6xl">
          <div className="h-10 w-64 animate-pulse rounded" style={{ background: T.inset }} />
          <div className="mt-6 h-96 animate-pulse rounded-xl" style={{ background: T.panel }} />
        </div>
      </main>
    );
  }

  return (
    <main className="relative min-h-screen px-4 py-3 md:px-8 md:py-5" style={{ background: T.page }}>
      <link rel="stylesheet" href={FONTS_URL} />
      <div className="pointer-events-none absolute inset-0" style={{ background: T.canvasGlow }} />

      <div className="relative z-10 mx-auto max-w-6xl">
        <nav aria-label="Session navigation" className="mb-8 flex flex-wrap items-center gap-x-5 gap-y-1 border-b pb-3 text-xs font-semibold" style={{ borderColor: T.border, color: T.inkSoft }}>
          <Link href="/admin" className="mr-auto inline-flex min-h-10 items-center gap-2" style={{ color: T.ink }}>
            <span aria-hidden="true">←</span> The Darkroom
          </Link>
          <Link href="/dashboard" className="inline-flex min-h-10 items-center">Client view</Link>
          <button type="button" onClick={signOut} className="min-h-10">Sign out</button>
        </nav>
        <header className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          <h1 className="text-4xl tracking-tight sm:text-5xl" style={{ color: T.ink, fontFamily: T.display }}>Portal Sessions</h1>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={openCreateDrawer} className="min-h-11 rounded-lg px-4 text-sm font-semibold" style={{ background: T.action, color: T.actionText }}>
              + New session
            </button>
            <button type="button" onClick={scanSentEmails} disabled={scanningInvoices}
              title="Scan Gmail for session dates, delivery dates, invoices, contracts, and deposit payments"
              className="min-h-11 rounded-lg border px-4 text-sm font-semibold disabled:opacity-60" style={{ borderColor: T.borderStrong, color: T.inkSoft }}>
              {scanningInvoices ? "Scanning…" : "Scan Gmail"}
            </button>
          </div>
        </header>

        {error && (
          <div role="alert" className="mb-5 rounded-lg border p-4 text-sm font-bold" style={{ background: T.redBg, borderColor: T.redBorder, color: T.red }}>
            {error}
          </div>
        )}
        {message && (
          <div role="status" className="mb-5 rounded-lg border p-4 text-sm font-bold" style={{ background: T.greenBg, borderColor: T.greenBorder, color: T.green }}>
            {message}
          </div>
        )}

        <AdminSessionToolbar
          query={query}
          onQueryChange={(value) => {
            setFocusedSessionId(null);
            setQuery(value);
          }}
          statusFilter={statusFilter}
          onStatusFilterChange={(status) => {
            setFocusedSessionId(null);
            setStatusFilter(status);
          }}
          loginFilter={loginFilter}
          onLoginFilterChange={(filter) => {
            setFocusedSessionId(null);
            setLoginFilter(filter);
          }}
          loginCounts={loginCounts}
          shownCount={filteredSessions.length}
          totalCount={sessions.length}
        />

        <AdminSessionTable
          sessions={filteredSessions}
          onEdit={openEditDrawer}
          onPreview={setPreviewEmail}
          onUpdateStatus={updateSessionStatus}
          statusSaving={statusSaving}
          gmailSyncing={gmailSyncing}
          onSyncFromGmail={syncFromGmail}
          onDelete={deleteSession}
          onUnlinkAccount={unlinkAccount}
          onUpdateInvoice={(session, status) => updateSessionField(session, { invoiceStatus: status ?? "" })}
          onUpdateContract={(session, status) => updateSessionField(session, { contractStatus: status ?? "" })}
          onUpdateField={updateSessionField}
          onMoveUp={(id) => moveSession(id, "up")}
          onMoveDown={(id) => moveSession(id, "down")}
          deletingId={deletingId}
          unlinkingId={unlinkingId}
        />
      </div>

      <AdminSessionDrawer
        open={drawerOpen}
        title={editing ? "Edit session" : "New session"}
        onClose={closeDrawer}
      >
        <AdminSessionForm
          initialSession={editing}
          contacts={contacts}
          saving={saving}
          onSubmit={saveSession}
        />
      </AdminSessionDrawer>

      {previewEmail && (
        <ClientPortalPreview
          email={previewEmail}
          onClose={() => setPreviewEmail(null)}
        />
      )}
    </main>
  );
}
