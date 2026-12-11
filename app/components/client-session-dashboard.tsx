"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import styles from "./session-workspace.module.css";
import { sessionWorkspaceTheme } from "./session-workspace-theme";
import PortalStyleTag from "@/app/components/portal-style-tag";
import SessionCard from "@/app/components/session-card";
import PortalNextStep from "@/app/components/portal-next-step";
import { G } from "@/lib/portalTheme";
import { buildGmailComposeUrl } from "@/lib/contactEmail";
import {
  CLIENT_SESSION_STATUS_LABELS,
  formatClientSessionDateTime,
  type ClientSessionDTO,
} from "@/lib/clientSessions";
import {
  buildPortalStatusPhrase,
  getPortalFirstName,
  selectActivePortalSession,
} from "@/lib/portalSessionDisplay";
import { supabase } from "@/lib/supabase";

type ClientSessionsResponse = {
  sessions?: ClientSessionDTO[];
  error?: string;
};

export default function ClientSessionDashboard({ sessionId }: { sessionId?: string } = {}) {
  const router = useRouter();
  const [sessions, setSessions] = useState<ClientSessionDTO[]>([]);
  const [email, setEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;

    async function loadSessions() {
      const { data } = await supabase.auth.getSession();
      const session = data.session;
      const token = session?.access_token;

      if (!token) {
        router.replace("/login?next=/dashboard");
        return;
      }

      setEmail(session.user.email ?? null);

      const res = await fetch("/api/client-sessions", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json() as ClientSessionsResponse;

      if (!alive) return;
      if (!res.ok) {
        setError(json.error ?? "Could not load your session dashboard.");
        setLoading(false);
        return;
      }

      setSessions(json.sessions ?? []);
      setError(null);
      setLoading(false);
    }

    const refresh = () => loadSessions().catch((err) => {
      console.error("[client-dashboard]", err);
      if (alive) {
        setError("Could not load your session dashboard.");
        setLoading(false);
      }
    });
    void refresh();
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", onVisible);

    return () => { alive = false; document.removeEventListener("visibilitychange", onVisible); };
  }, [router]);

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  const contactChrisUrl = buildGmailComposeUrl({
    subject: "SoloXSnaps client portal question",
    body: email
      ? `Hi Chris,\n\nI'm reaching out from the client portal.\n\nMy account email: ${email}\n\nQuestion:\n`
      : "Hi Chris,\n\nI'm reaching out from the client portal.\n\nQuestion:\n",
  });

  const activeSession = sessionId ? sessions.find(session => session.id === sessionId) ?? null : selectActivePortalSession(sessions);
  const otherSessions = activeSession && !sessionId
    ? sessions.filter((s) => s.id !== activeSession.id)
    : [];
  const firstName = activeSession ? getPortalFirstName(activeSession.clientName) : null;

  if (loading) {
    return (
      <main className="gp-root px-5 py-8 md:px-8 md:py-10" aria-busy="true" aria-label="Loading your sessions">
        <PortalStyleTag />
        <div className="mx-auto max-w-4xl">
          <div className="gp-skeleton mb-8 h-8 w-56" />
          <div className="gp-skeleton mb-4 h-24 w-full max-w-xl" />
          <div className="gp-skeleton h-80 w-full" />
        </div>
      </main>
    );
  }

  return (
    <main className={`gp-root ${styles.page}`} style={sessionWorkspaceTheme}>
      <PortalStyleTag />
      <div className={styles.wrap}>
        <header className={styles.header}>
          <div className={styles.brand}>
            <Link href="/" className="gp-display">SoloXSnaps</Link>
            <span>Your sessions</span>
          </div>
          <nav className={styles.account} aria-label="Client account">
            {email && <span>{email}</span>}
            {sessionId && <Link href="/dashboard">All sessions</Link>}
            <a href={contactChrisUrl} target="_blank" rel="noopener noreferrer">Email Chris</a>
            <button type="button" onClick={signOut}>Sign out</button>
          </nav>
        </header>

        {error ? (
          <div role="alert" className="gp-panel gp-in" style={{ marginTop: 24, padding: "26px 28px" }}>
            <p style={{ fontSize: "13px", fontWeight: 600, color: G.red, margin: 0 }}>{error}</p>
          </div>
        ) : !activeSession ? (
          /* Empty state */
          <div className="gp-panel gp-in" style={{ marginTop: 24, padding: "34px 32px" }}>
            <h1 className="gp-display" style={{ fontSize: "clamp(1.8rem, 4vw, 2.6rem)", margin: 0, lineHeight: 1.1 }}>
              No linked session<br />
              <em style={{ fontStyle: "italic", color: G.inkSoft }}>yet.</em>
            </h1>
            <p style={{ marginTop: "14px", fontSize: "13px", color: G.inkSoft, lineHeight: 1.7, maxWidth: "420px" }}>
              No session is connected to this email. If you recently booked, your
              session may not be linked yet — send a note and Chris will connect it.
            </p>
            <div style={{ marginTop: "24px", display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <a href={contactChrisUrl} target="_blank" rel="noopener noreferrer" className="gp-btn">
                Email Chris
              </a>
              <Link href="/" className="gp-ghost">Return to main site</Link>
            </div>
          </div>
        ) : (
          <>
            <div className={styles.overview}>
              <div>
                <h1 className={`gp-display ${styles.title}`}>
                  <span className={styles.greeting}>{firstName ? `Hi ${firstName}` : "Welcome back"}</span>
                  {activeSession.sessionType || "Your photo session"}
                </h1>
                <div className={styles.subline}>
                  <span className={styles.status}>{buildPortalStatusPhrase(activeSession)}</span>
                  {activeSession.sessionDate && <span>{formatClientSessionDateTime(activeSession.sessionDate)}</span>}
                </div>
              </div>
              <PortalNextStep sessions={sessionId ? [activeSession] : sessions} visibleSessionId={activeSession.id} />
            </div>
            <SessionCard session={activeSession} inWorkspace={Boolean(sessionId)} />

            {/* Other sessions */}
            {otherSessions.length > 0 && (
              <section className={styles.other}>
                <h2 className="gp-display">Other sessions</h2>
                <div className="flex flex-col gap-2.5">
                  {otherSessions.map((session) => {
                    const open = expandedId === session.id;
                    const delivered = session.currentStatus === "delivered";
                    return (
                      <div key={session.id}>
                        <button
                          type="button"
                          className={styles.row}
                          data-open={open}
                          onClick={() => setExpandedId(open ? null : session.id)}
                          aria-expanded={open}
                          aria-controls={`session-detail-${session.id}`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="gp-display" style={{ fontSize: "17px", lineHeight: 1.25 }}>
                                {session.sessionType || "Photo session"}
                              </div>
                              <div className="text-sm" style={{ marginTop: "4px", color: G.inkSoft }}>
                                {formatClientSessionDateTime(session.sessionDate)}
                              </div>
                            </div>
                            <div className="flex items-center gap-2.5">
                              <span className="gp-chip" style={{ color: delivered ? G.green : G.inkSoft }} data-done={delivered}>
                                {CLIENT_SESSION_STATUS_LABELS[session.currentStatus]}
                              </span>
                              <span aria-hidden style={{ color: G.inkFaint, fontSize: "12px" }}>
                                {open ? "▴" : "▾"}
                              </span>
                            </div>
                          </div>
                        </button>
                        {open && (
                          <div id={`session-detail-${session.id}`}>
                            <SessionCard session={session} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Footer line */}
            <p className={styles.footer}>
              Securely matched to your account email — only your linked sessions appear here.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
