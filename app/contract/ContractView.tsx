// The contract as the client sees it, in the client portal's paper-and-ink
// theme: who it is for, the whole agreement, where it stands, and the
// signatures on it. Rendered on the server from the ContractDocument, the
// same object the PDF is drawn from.

import PortalStyleTag from "@/app/components/portal-style-tag";
import { formatSignedAt, type ContractDocument, type ContractDocumentSignature } from "@/lib/contracts/document";
import type { ClientContractStatus } from "@/lib/contracts/status";
import { formatLongDate } from "@/lib/invoices/document";
import { G } from "@/lib/portalTheme";
import { PracticeBanner } from "../invoice/PracticeBanner";
import { AgreementText } from "./AgreementText";
import { PrintButton } from "./PrintButton";

type Tone = { color: string; bg: string; border: string };
const AMBER: Tone = { color: G.accent, bg: G.accentBg, border: G.accentBorder };
const GREEN: Tone = { color: G.green, bg: G.greenBg, border: G.greenBorder };
const RED: Tone = { color: G.red, bg: G.redBg, border: G.redBorder };
const QUIET: Tone = { color: G.inkSoft, bg: G.inset, border: G.insetBorder };

const STATUS: Record<ClientContractStatus, { label: string; tone: Tone }> = {
  awaiting_signature: { label: "Awaiting your signature", tone: AMBER },
  signature_received: { label: "Signature received", tone: AMBER },
  completed: { label: "Signed", tone: GREEN },
  declined: { label: "Declined", tone: QUIET },
  expired: { label: "Expired", tone: RED },
  void: { label: "Cancelled", tone: QUIET },
  replaced: { label: "Replaced", tone: QUIET },
};

const PAGE_STYLES = `
  .sxs-clause { font-size: 15.5px; line-height: 1.72; color: ${G.inkSoft}; }
  .sxs-perforation { border-top: 2px dashed ${G.borderStrong}; position: relative; }
  .sxs-perforation::before, .sxs-perforation::after {
    content: ""; position: absolute; top: -11px; width: 20px; height: 20px; border-radius: 999px; background: ${G.page};
    box-shadow: inset 0 0 0 1px ${G.border};
  }
  .sxs-perforation::before { left: -11px; }
  .sxs-perforation::after { right: -11px; }
  .sxs-script { font-family: ${G.display}; font-style: italic; font-size: 30px; line-height: 1.2; color: ${G.ink}; }
  @media (prefers-reduced-motion: no-preference) {
    .sxs-rise { animation: sxs-rise 520ms cubic-bezier(0.2, 0.7, 0.2, 1) both; }
    .sxs-rise-2 { animation-delay: 90ms; }
    @keyframes sxs-rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
  }
  @media print {
    .sxs-no-print { display: none !important; }
    .gp-root { background: ${G.panel} !important; }
    .gp-panel { box-shadow: none !important; border: 0 !important; }
    .sxs-clause { font-size: 11pt; color: ${G.ink}; }
  }
`;

function Chip({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-md px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em]"
      style={{ color: tone.color, background: tone.bg, border: `1px solid ${tone.border}`, fontFamily: G.mono }}>
      {children}
    </span>
  );
}

function Masthead({ doc }: { doc: ContractDocument }) {
  const status = doc.draft ? { label: "Draft", tone: QUIET } : STATUS[doc.status];
  return (
    <header className="sxs-rise flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="gp-mono" style={{ color: G.accent }}>{doc.business.name}</p>
        <h1 className="gp-display mt-2 text-4xl sm:text-5xl">Agreement <span style={{ color: G.inkFaint }}>#</span>{doc.number}</h1>
      </div>
      <Chip tone={status.tone}>{status.label}</Chip>
    </header>
  );
}

/** One sentence on where things stand, in the client's terms. */
function standing(doc: ContractDocument): { title: string; body: string } {
  const name = doc.client.firstName || "there";
  const studio = doc.business.name;
  if (doc.status === "completed") return { title: `Thank you, ${name}.`, body: "This agreement is signed by everyone. You can download the completed copy at any time from this page." };
  if (doc.status === "signature_received") return { title: `Thank you, ${name}. Your signature was received.`, body: `The agreement will be complete once ${studio} has signed as well. Come back to this page for the completed copy.` };
  if (doc.status === "declined") return { title: "This agreement was declined.", body: `Nothing was signed. If that was a mistake, reply to ${studio} and a new one can be sent.` };
  if (doc.status === "expired") return { title: "The time to sign this agreement has passed.", body: `Reply to ${studio} and a new one can be sent.` };
  if (doc.status === "void") return { title: "This agreement was cancelled.", body: `It is no longer in effect as sent. If you were expecting something else, reply to ${studio}.` };
  if (doc.status === "replaced") return { title: "This agreement was replaced by a newer version.", body: `Please use the link in the most recent email from ${studio}.` };
  const deadline = doc.signBy ? ` Please sign by ${formatLongDate(doc.signBy)}.` : "";
  return { title: `Hi ${name}, here is your agreement.`, body: `Please read it through. When you are ready, sign at the bottom of this page.${deadline}` };
}

function Facts({ doc }: { doc: ContractDocument }) {
  const when = [doc.session.date, doc.session.time].filter(Boolean).join(" at ");
  const facts: [string, string][] = [
    ["Prepared for", doc.client.name],
    ["Session", doc.session.type || "Photography session"],
    ["When", when || "To be confirmed"],
    ["Where", doc.session.location || "To be confirmed"],
  ];
  return (
    <dl className="grid gap-5 sm:grid-cols-2">
      {facts.map(([label, value]) => (
        <div key={label}>
          <dt className="gp-mono">{label}</dt>
          <dd className="mt-1.5 text-sm leading-relaxed" style={{ color: G.ink }}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function SignatureLine({ label, signature }: { label: string; signature: ContractDocumentSignature | undefined }) {
  return (
    <div>
      <p className="gp-mono">{label}</p>
      <div className="mt-2 flex h-16 items-end pb-1" style={{ borderBottom: `1px solid ${G.ink}` }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a signature drawn on this page, kept as an inline PNG */}
        {signature?.png && <img src={signature.png} alt={`Signature of ${signature.name}`} className="h-14 w-auto" />}
        {signature && !signature.png && <span className="sxs-script">{signature.text || signature.name}</span>}
      </div>
      {signature
        ? <p className="mt-2 text-xs leading-relaxed" style={{ color: G.inkSoft }}><span className="block font-semibold" style={{ color: G.ink }}>{signature.name}</span>Signed electronically {formatSignedAt(signature.signedAt)}</p>
        : <p className="mt-2 text-xs" style={{ color: G.inkFaint }}>Not yet signed</p>}
    </div>
  );
}

function Signatures({ doc }: { doc: ContractDocument }) {
  const signed = (role: "client" | "photographer") => doc.signatures.find((signature) => signature.role === role);
  return (
    <div className="grid gap-8 sm:grid-cols-2">
      <SignatureLine label="Client" signature={signed("client")} />
      {doc.countersignRequired && <SignatureLine label="Photographer" signature={signed("photographer")} />}
    </div>
  );
}

interface Props {
  doc: ContractDocument;
  pdfHref: string;
  /** The strip shown only to the signed-in photographer. */
  photographerNote: React.ReactNode;
  /** The signing steps, when the client can still sign. */
  children?: React.ReactNode;
}

export function ContractView({ doc, pdfHref, photographerNote, children }: Props) {
  const { title, body } = standing(doc);
  const tone = doc.status === "completed" ? G.green : G.ink;
  return (
    <div className="gp-root">
      <PortalStyleTag />
      <style>{PAGE_STYLES}</style>
      {doc.practice && <PracticeBanner />}
      {photographerNote}
      <main className="mx-auto max-w-2xl px-4 py-10 sm:py-14">
        <Masthead doc={doc} />
        <article className="gp-panel sxs-rise sxs-rise-2 mt-8 overflow-hidden">
          <section aria-label="Where this agreement stands" className="sxs-no-print p-6 sm:p-8">
            <p className="gp-display text-2xl" style={{ color: tone }}>{title}</p>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: G.inkSoft }}>{body}</p>
            {doc.status === "completed" && <a href={pdfHref} className="gp-btn mt-5">Download signed copy</a>}
            <div className="mt-7"><Facts doc={doc} /></div>
          </section>
          <div className="sxs-perforation sxs-no-print" aria-hidden />
          <section aria-label="The agreement" className="p-6 sm:p-8"><AgreementText blocks={doc.blocks} /></section>
          <div className="sxs-perforation" aria-hidden />
          <section aria-labelledby="signatures-heading" className="p-6 sm:p-8">
            <h2 id="signatures-heading" className="gp-mono mb-5">Signatures</h2>
            <Signatures doc={doc} />
          </section>
          {children && (
            <>
              <div className="sxs-perforation sxs-no-print" aria-hidden />
              <section aria-labelledby="sign-heading" className="sxs-no-print p-6 sm:p-8">
                <h2 id="sign-heading" className="gp-mono mb-4">Sign this agreement</h2>
                {children}
              </section>
            </>
          )}
        </article>
        <footer className="sxs-no-print mt-6 text-sm" style={{ color: G.inkSoft }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2">
              <a href={pdfHref} className="gp-ghost">{doc.status === "completed" ? "Download signed PDF" : "Download PDF"}</a>
              <PrintButton className="gp-ghost" />
            </div>
            <p>
              Questions?{" "}
              {doc.business.contactEmail ? <a href={`mailto:${doc.business.contactEmail}`} className="underline" style={{ color: G.ink }}>{doc.business.contactEmail}</a> : `Reply to ${doc.business.name}.`}
            </p>
          </div>
          {doc.sha256 && (
            <p className="mt-5 break-all text-[11px] leading-relaxed" style={{ color: G.inkFaint, fontFamily: G.mono }}>
              Document fingerprint (SHA-256): {doc.sha256}
            </p>
          )}
        </footer>
      </main>
    </div>
  );
}

/** `photographerNote` is there only while the photographer is practising as the client of an expired link. */
export function ContractLinkExpired({ photographerNote = null }: { photographerNote?: React.ReactNode }) {
  return (
    <div className="gp-root">
      <PortalStyleTag />
      {photographerNote}
      <main className="mx-auto max-w-md px-4 py-24 text-center">
        <p className="gp-mono" style={{ color: G.accent }}>SoloXSnaps</p>
        <h1 className="gp-display mt-3 text-3xl">This link has expired</h1>
        <p className="mt-3 text-sm leading-relaxed" style={{ color: G.inkSoft }}>For your privacy, contract links stop working after a while. Reply to the email it came in and a fresh link will be sent to you.</p>
      </main>
    </div>
  );
}
