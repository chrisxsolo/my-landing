import { PrintButton } from "@/app/contract/PrintButton";

export function DocumentHero({ business, name, children, image }: { business: string; name?: string; children?: React.ReactNode; image?: string }) {
  return <header className={children ? "doc-hero" : "doc-hero doc-masthead"}>
    {/* eslint-disable-next-line @next/next/no-img-element -- supports the studio's configured banner host */}
    <img src={image || "/images/documents/coast.jpg"} alt="" fetchPriority="high" referrerPolicy="no-referrer" />
    <div className="doc-cover-copy">
      <p className="doc-brand">{business}</p>
      {children && <div className="doc-greeting"><strong>Hi {name || "there"},</strong> {children}</div>}
    </div>
  </header>;
}

export function DocumentTools({ pdfHref }: { pdfHref: string }) {
  return <div className="doc-tools sxs-no-print">
    <PrintButton className="doc-icon" icon />
    <a href={pdfHref} className="doc-icon" aria-label="Download PDF" title="Download PDF">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M12 3v14m-7-7 7 7 7-7M4 21h16" /></svg>
      <span>Download PDF</span>
    </a>
  </div>;
}

export function DocumentFacts({ business, client, date }: { business: string; client: string; date: string }) {
  return <dl className="doc-facts">{[["From", business], ["To", client], ["Issue date", date || "Not issued"]].map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}

export function DocumentFooter({ business, email }: { business: string; email: string }) {
  return <footer className="doc-footer sxs-no-print"><p>{business}</p><p>Questions? {email ? <a href={`mailto:${email}`}>Contact {business}</a> : "Reply to the email this came in."}</p></footer>;
}
