import { Fragment } from "react";
import { formatLongDate, type InvoiceDocument, type InvoiceDocumentPayment } from "@/lib/invoices/document";
import { formatCents } from "@/lib/invoices/money";

export function InvoiceItems({ doc }: { doc: InvoiceDocument }) {
  return <section className="doc-card" aria-labelledby="items-heading">
    <h2 id="items-heading" className="doc-section-title">Items</h2>
    <table className="doc-table">
      <thead><tr><th scope="col" className="doc-item">Item</th><th scope="col" className="doc-qty">Qty</th><th scope="col">Price</th><th scope="col">Amount</th></tr></thead>
      <tbody>{doc.lines.map((line, index) => <Fragment key={index}><tr className={line.description ? "doc-described-item" : undefined}>
        <td>{line.name}{line.description && <p className="doc-description doc-desktop-description">{line.description}</p>}</td>
        <td>{line.quantity}</td><td>{formatCents(line.unitCents)}</td><td>{line.discount ? "−" : ""}{formatCents(line.amountCents)}</td>
      </tr>{line.description && <tr className="doc-mobile-description"><td colSpan={4}><p className="doc-description">{line.description}</p></td></tr>}</Fragment>)}</tbody>
    </table>
    <InvoiceTotals doc={doc} />
    {(doc.session.date || doc.session.time || doc.session.location) && <section className="doc-note" aria-labelledby="session-heading">
      <h3 id="session-heading" className="doc-label">Session details</h3>
      <p>{[formatLongDate(doc.session.date), doc.session.time, doc.session.location].filter(Boolean).join(" · ")}</p>
    </section>}
    {doc.notes.trim() && <section className="doc-note" aria-labelledby="notes-heading"><h3 id="notes-heading" className="doc-label">Note</h3><p>{doc.notes}</p></section>}
  </section>;
}

function InvoiceTotals({ doc }: { doc: InvoiceDocument }) {
  const rows: [string, number][] = [
    ...(doc.discountCents || doc.taxCents ? [["Subtotal", doc.subtotalCents] as [string, number]] : []),
    ...(doc.discountCents ? [["Discount", -doc.discountCents] as [string, number]] : []),
    ...(doc.taxCents ? [["Tax", doc.taxCents] as [string, number]] : []),
    ["Total", doc.totalCents],
    ...(doc.paidCents ? [["Paid", -doc.paidCents] as [string, number]] : []),
    ...(doc.settlement === "void" ? [] : [["Amount Due", doc.outstandingCents] as [string, number]]),
  ];
  return <dl className="doc-totals">{rows.map(([label, cents]) => <div key={label} className={label === "Amount Due" ? "doc-total-due" : ""}>
    <dt>{label}</dt><dd>{cents < 0 ? "−" : ""}{formatCents(Math.abs(cents))}</dd>
  </div>)}</dl>;
}

export function InvoiceSchedule({ payments }: { payments: InvoiceDocumentPayment[] }) {
  if (!payments.length) return null;
  return <section className="doc-card" aria-labelledby="schedule-heading">
    <h2 id="schedule-heading" className="doc-section-title">Payment Schedule</h2>
    <table className="doc-table doc-schedule" role="table">
      <thead role="rowgroup"><tr role="row">{["Payment", "Amount", "Due", "Status"].map((label) => <th role="columnheader" scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody role="rowgroup">{payments.map((payment, index) => <tr key={index} role="row">
        <td role="cell"><strong>{payment.label}</strong><small className="block">Payment {index + 1} of {payments.length}</small></td>
        <td role="cell">{formatCents(payment.amountCents)}{payment.remainingCents !== payment.amountCents && payment.status !== "paid" && <small className="block">{formatCents(payment.remainingCents)} left</small>}</td>
        <td role="cell"><span className="doc-schedule-due">Due </span>{payment.dueDate ? formatLongDate(payment.dueDate) : "On receipt"}{payment.receivedOn && <small className="block">Received {formatLongDate(payment.receivedOn)}</small>}</td>
        <td role="cell"><span className="doc-status" data-tone={payment.status === "paid" ? "success" : payment.status === "overdue" ? "danger" : undefined}>{payment.statusLabel}</span></td>
      </tr>)}</tbody>
    </table>
  </section>;
}
