import Link from "next/link";
import { C } from "@/lib/colors";
import { formatClientSessionDateTime, type ClientSessionDTO } from "@/lib/clientSessions";
import { selectPortalNextStep } from "@/lib/portalNextStep";

export default function PortalNextStep({ sessions }: { sessions: readonly ClientSessionDTO[] }) {
  const next = selectPortalNextStep(sessions);
  if (!next) return null;
  return (
    <section aria-labelledby="portal-next-step-title" className="gp-panel mb-6 p-6 sm:p-7"
      style={{ borderColor: C.document.borderStrong, background: C.document.panel }}>
      <p className="gp-mono" style={{ color: C.document.inkSoft, margin: "0 0 10px" }}>
        {next.kind === "payment_pending" ? "Payment update" : "Your next step"}
      </p>
      <h2 id="portal-next-step-title" className="gp-display"
        style={{ fontSize: "clamp(1.6rem, 4vw, 2.2rem)", lineHeight: 1.2, margin: 0 }}>
        {next.title}
      </h2>
      <p style={{ color: C.document.inkSoft, margin: "12px 0 6px", lineHeight: 1.6 }}>{next.description}</p>
      <p className="gp-mono" style={{ margin: "0 0 20px" }}>
        {[next.session.sessionType || "Photo session", next.session.sessionDate && formatClientSessionDateTime(next.session.sessionDate)]
          .filter(Boolean).join(" · ")}
      </p>
      <Link href={next.href} className="gp-btn">{next.action} <span aria-hidden="true">→</span></Link>
    </section>
  );
}
