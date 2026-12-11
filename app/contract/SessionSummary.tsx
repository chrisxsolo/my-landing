import type { ContractDocument } from "@/lib/contracts/document";

export function SessionSummary({ session }: { session: ContractDocument["session"] }) {
  const facts = [["Session", session.type], ["Date", session.date], ["Time", session.time], ["Location", session.location], ["Package", session.package], ["Total price", session.price]];
  if (!facts.some(([, value]) => value)) return null;
  return <section aria-label="Your session" className="doc-session-summary">
    <h2 className="text-lg font-medium mb-4">Your session</h2>
    <dl className="doc-session-facts">{facts.filter(([, value]) => value).map(([label, value]) => <div key={label}>
      <dt className="doc-label">{label}</dt><dd className="mt-1 whitespace-pre-line">{value}</dd>
    </div>)}</dl>
  </section>;
}
