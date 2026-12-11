import Link from "next/link";
import { formatClientSessionDateTime, type ClientSessionDTO } from "@/lib/clientSessions";
import { selectPortalNextStep } from "@/lib/portalNextStep";
import styles from "./session-workspace.module.css";

export default function PortalNextStep({ sessions, visibleSessionId }: {
  sessions: readonly ClientSessionDTO[];
  visibleSessionId?: string;
}) {
  const next = selectPortalNextStep(sessions);
  if (!next) return null;
  return (
    <section aria-labelledby="portal-next-step-title" className={styles.action}>
      <p className={styles.actionLabel}>{next.kind === "payment_pending" ? "Payment update" : "Your next step"}</p>
      <h2 id="portal-next-step-title" className="gp-display">{next.title}</h2>
      <p>{next.description}</p>
      {next.session.id !== visibleSessionId && <p>
        {[next.session.sessionType || "Photo session", next.session.sessionDate && formatClientSessionDateTime(next.session.sessionDate)]
          .filter(Boolean).join(" · ")}
      </p>}
      <Link href={next.href} className="gp-btn">{next.action}<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M2 8h11m-5-5 5 5-5 5" /></svg></Link>
    </section>
  );
}
