import { C } from "@/lib/colors";
import { DocumentStyles } from "@/app/components/client-documents/DocumentStyles";
import { DocumentFacts, DocumentFooter, DocumentHero, DocumentTools } from "@/app/components/client-documents/DocumentShell";
import { formatSignedAt, type ContractDocument, type ContractDocumentSignature } from "@/lib/contracts/document";
import type { ClientContractStatus } from "@/lib/contracts/status";
import { formatLongDate } from "@/lib/invoices/document";
import { PracticeBanner } from "../invoice/PracticeBanner";
import { AgreementText } from "./AgreementText";
import { SigningAction } from "./SigningAction";
import { SIGNING_FORM_ID } from "./signingUi";
import { SessionSummary } from "./SessionSummary";

const STATUS: Record<ClientContractStatus, string> = {
  awaiting_signature: "Awaiting signature", signature_received: "Signature received", completed: "Signed",
  declined: "Declined", expired: "Expired", void: "Cancelled", replaced: "Replaced",
};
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
  return { title: "Please review and sign this contract.", body: `Please read it through. When you are ready, sign at the bottom of this page.${deadline}` };
}

function SignatureLine({ label, signature }: { label: string; signature: ContractDocumentSignature | undefined }) {
  return <div>
    <p className="doc-label">{label}</p>
    <div className="mt-3 flex h-20 items-end pb-2" style={{ borderBottom: `1px solid ${C.document.borderStrong}` }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- signature is an inline PNG */}
      {signature?.png && <img src={signature.png} alt={`Signature of ${signature.name}`} className="h-14 w-auto" />}
      {signature && !signature.png && <span className="sxs-script">{signature.text || signature.name}</span>}
    </div>
    {signature ? <p className="mt-3 text-sm"><span className="block">{signature.name}</span>Signed electronically {formatSignedAt(signature.signedAt)}</p>
      : <p className="mt-3 text-sm" style={{ color: C.document.inkFaint }}>Not yet signed</p>}
  </div>;
}

interface Props {
  doc: ContractDocument;
  pdfHref: string;
  photographerNote: React.ReactNode;
  children?: React.ReactNode;
  journey?: React.ReactNode;
}

function ContractSummary({ doc, pdfHref, children }: Omit<Props, "photographerNote">) {
  const { body } = standing(doc);
  return <section className="doc-card" aria-label="Where this agreement stands">
    <div className="doc-summary-head"><h1 className="doc-title">{doc.client.name ? `${doc.client.name} Contract` : `Contract #${doc.number}`}</h1>
      <span className="doc-status" data-tone={doc.status === "completed" ? "success" : doc.status === "expired" ? "danger" : undefined}>{doc.draft ? "Draft" : STATUS[doc.status]}</span>
      <DocumentTools pdfHref={pdfHref} />
    </div>
    <DocumentFacts business={doc.business.name} client={doc.client.name} date={doc.sentAt ? new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "long", day: "numeric", year: "numeric" }).format(new Date(doc.sentAt)) : ""} />
    {doc.signBy && doc.status === "awaiting_signature" && <p className="mb-5 text-sm">Please sign by {formatLongDate(doc.signBy)}.</p>}
    <SessionSummary session={doc.session} />
    {children ? <SigningAction />
      : doc.status === "completed" ? <a href={pdfHref} className="gp-btn w-full sxs-no-print">Download signed copy</a>
      : <p>{body}</p>}
  </section>;
}

function Signatures({ doc, children }: Pick<Props, "doc" | "children">) {
  const client = doc.signatures.find((signature) => signature.role === "client");
  const photographer = doc.signatures.find((signature) => signature.role === "photographer");
  return <section id="signatures" aria-labelledby="signatures-heading" className="doc-signatures">
    <h2 id="signatures-heading" className="doc-section-title">Signatures</h2>
    {children && !client ? <div className="sxs-no-print">
      <details id={SIGNING_FORM_ID}><summary className="doc-sign-start">Click here to sign <span className="float-right" aria-hidden>→</span></summary>{children}</details>
      <p className="mt-4">{doc.client.name}</p>
    </div> : <SignatureLine label="Client" signature={client} />}
    {doc.countersignRequired && <div className="mt-10"><SignatureLine label="Photographer" signature={photographer} /></div>}
  </section>;
}

export function ContractView({ doc, pdfHref, photographerNote, children, journey }: Props) {
  const { title } = standing(doc);
  return <div className="doc-root">
    <DocumentStyles />
    {doc.practice && <PracticeBanner />}
    {photographerNote}
    <DocumentHero business={doc.business.name} name={doc.client.firstName} image={doc.business.bannerImageUrl}>{title}</DocumentHero>
    <main className="doc-content">
      <ContractSummary doc={doc} pdfHref={pdfHref}>{children}</ContractSummary>
      {journey}
      <article className="doc-card" aria-label="The agreement"><AgreementText blocks={doc.blocks} /><Signatures doc={doc}>{children}</Signatures></article>
      <DocumentFooter business={doc.business.name} email={doc.business.contactEmail} />
      {doc.sha256 && <details className="sxs-no-print text-xs break-all" style={{ color: C.document.inkFaint }}><summary className="cursor-pointer">Document verification</summary><p className="mt-2">Document fingerprint (SHA-256): {doc.sha256}</p></details>}
    </main>
  </div>;
}

export function ContractLinkExpired({ photographerNote = null, recovery }: { photographerNote?: React.ReactNode; recovery?: React.ReactNode }) {
  return <div className="doc-root"><DocumentStyles />{photographerNote}<main className="mx-auto max-w-md px-6 py-24 text-center">
    <p className="doc-label">SoloXSnaps</p><h1 className="text-3xl mt-4">This link has expired</h1>
    <p className="mt-4">For your privacy, contract links stop working after a while. Reply to the email it came in and a fresh link will be sent to you.</p>
    {recovery}
  </main></div>;
}
