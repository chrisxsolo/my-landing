import styles from "./session-workspace.module.css";
import { sessionWorkspaceTheme } from "./session-workspace-theme";
import Link from "next/link";
import {
  CLIENT_SESSION_TIME_ZONE,
  formatClientSessionDateTime,
  type ClientSessionDTO,
} from "@/lib/clientSessions";
import type { PortalDocumentTile } from "@/lib/portalDocuments/types";
import { G } from "@/lib/portalTheme";
import PortalStyleTag from "@/app/components/portal-style-tag";
import SessionProgressTracker from "@/app/components/session-progress-tracker";
import { LIVE_ORIGIN } from "@/lib/invoices/origin";

type SessionCardProps = {
  session: ClientSessionDTO;
  inWorkspace?: boolean;
};

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: CLIENT_SESSION_TIME_ZONE,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${value}T12:00:00Z`));
}

type DetailTile = {
  label: string;
  value: string | null;
  link?: { href: string; text: string };
};

/** A linked native document when there is one, otherwise the status typed on the session. */
function documentTile(label: string, document: PortalDocumentTile | null | undefined, stored: string | null): DetailTile {
  if (!document) return { label, value: stored };
  return {
    label,
    value: document.status,
    link: document.href ? { href: document.href, text: document.action } : undefined,
  };
}

function sessionGalleryLink(session: ClientSessionDTO): string | null {
  if (session.documents?.galleryHref) return session.documents.galleryHref;
  if (!session.documents || !session.galleryUrl) return session.galleryUrl;
  try {
    const url = new URL(session.galleryUrl);
    const siteHost = new URL(LIVE_ORIGIN).hostname.replace(/^www\./, "");
    const host = url.hostname.replace(/^www\./, "");
    if (!["http:", "https:"].includes(url.protocol) || host === siteHost || host.endsWith(".vercel.app") || host === "localhost") return null;
    return session.galleryUrl;
  } catch { return null; }
}

function SessionFields({ items, documents = false }: { items: DetailTile[]; documents?: boolean }) {
  return (
    <dl className={documents ? styles.docs : styles.facts}>
      {items.map(({ label, value, link }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value || "—"}</dd>
          {link && <dd className={styles.docAction}><Link href={link.href} className={styles.docLink}>{link.text}</Link></dd>}
        </div>
      ))}
    </dl>
  );
}

export default function SessionCard({ session, inWorkspace = false }: SessionCardProps) {
  const galleryUrl = sessionGalleryLink(session);
  const facts = [
    { label: "Date", value: formatClientSessionDateTime(session.sessionDate) },
    { label: "Location", value: session.location },
    { label: "Meeting point", value: session.meetingPoint },
    { label: "Est. delivery", value: formatDate(session.estimatedDeliveryDate) },
  ];
  const documents = [
    documentTile("Contract", session.documents?.contract, session.contractStatus),
    documentTile("Invoice", session.documents?.invoice, session.invoiceStatus),
  ];

  return (
    <article className={styles.card} style={sessionWorkspaceTheme}>
      <PortalStyleTag />
      <header className={styles.cardHead}>
        <h2 className="gp-display">Session details</h2>
        <div className={styles.links}>
          {!inWorkspace && <Link href={`/dashboard/sessions/${session.id}`} className={styles.quietLink}>Session workspace</Link>}
          {session.documents?.bookingHref && <Link href={session.documents.bookingHref} className={styles.quietLink}>Booking, payments &amp; preparation</Link>}
          {galleryUrl && <Link href={galleryUrl} className={styles.quietLink}>View gallery</Link>}
        </div>
      </header>
      <SessionFields items={facts} />
      {session.documents?.unavailable && <p role="alert" style={{ color: G.red }}>We could not check your documents. Refresh this page to try again.</p>}
      <SessionFields items={documents} documents />
      {session.clientNotes && <div className={styles.note}><strong>Note from Chris</strong><p>{session.clientNotes}</p></div>}
      <SessionProgressTracker status={session.currentStatus} />
    </article>
  );
}
